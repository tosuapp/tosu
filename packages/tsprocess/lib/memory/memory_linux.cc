#ifdef __unix__
#include <dirent.h>
#include <fcntl.h>
#include <sys/stat.h>
#include <sys/uio.h>
#include <unistd.h>
#include <algorithm>
#include <cctype>
#include <cerrno>
#include <charconv>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include "../logger.h"
#include "memory.h"

namespace {

std::string read_file(const std::string &path) {
  std::string content;

  const int fd = open(path.c_str(), O_RDONLY | O_CLOEXEC);
  if (fd == -1) {
    return content;
  }

  char buffer[4096];
  for (;;) {
    const ssize_t bytes_read = ::read(fd, buffer, sizeof(buffer));
    if (bytes_read > 0) {
      content.append(buffer, static_cast<size_t>(bytes_read));
      continue;
    }
    if (bytes_read == 0) {
      break;
    }
    if (errno == EINTR) {
      continue;
    }
    content.clear();
    break;
  }

  close(fd);
  return content;
}

}  // namespace

std::vector<uint32_t> memory::find_processes(const std::vector<std::string> &process_names) {
  std::vector<uint32_t> process_ids;
  const auto dir = opendir("/proc");
  if (dir) {
    dirent *entry;
    while ((entry = readdir(dir)) != nullptr) {
      if (entry->d_type == DT_DIR) {
        std::string pid_str(entry->d_name);
        bool is_pid = !pid_str.empty();
        for (const unsigned char c : pid_str) {
          if (!std::isdigit(c)) {
            is_pid = false;
            break;
          }
        }
        if (!is_pid) {
          continue;
        }

        uint32_t pid = 0;
        const auto [ptr, ec] = std::from_chars(pid_str.data(), pid_str.data() + pid_str.size(), pid);
        if (ec != std::errc()) {
          continue;
        }

        const auto cmdline_path = "/proc/" + pid_str + "/comm";
        const auto cmdline = read_file(cmdline_path);
        if (cmdline.empty()) {
          continue;
        }
        // Check if the process name matches any in the provided list
        for (const auto &process_name : process_names) {
          if (cmdline.find(process_name) != std::string::npos) {
            process_ids.push_back(pid);
            break;
          }
        }
      }
    }
    closedir(dir);
  }
  return process_ids;
}

void *memory::open_process(uint32_t id) {
  return reinterpret_cast<void *>(id);
}

void memory::close_handle(void *handle) {
  // do nothing
}

bool memory::is_process_exist(void *process) {
  const auto pid = reinterpret_cast<uintptr_t>(process);
  struct stat sts;
  const auto proc_path = "/proc/" + std::to_string(pid);
  if (stat(proc_path.c_str(), &sts) == -1 && errno == ENOENT) {
    return false;
  }
  return true;
}

// Returns the process creation time as unix epoch milliseconds, or 0 on failure.
// /proc/<pid> is created when the process starts, so its ctime approximates it.
uint64_t memory::get_process_start_time(void *process) {
  const auto pid = reinterpret_cast<uintptr_t>(process);
  struct stat sts;
  const auto proc_path = "/proc/" + std::to_string(pid);
  if (stat(proc_path.c_str(), &sts) != 0) {
    return 0;
  }
  return static_cast<uint64_t>(sts.st_ctime) * 1000ULL;
}

bool memory::is_process_64bit(uint32_t id) {
  const auto exe_path = "/proc/" + std::to_string(id) + "/exe";

  const int fd = open(exe_path.c_str(), O_RDONLY | O_CLOEXEC);
  if (fd == -1) {
    return false;
  }

  unsigned char header[5] = {};
  size_t total = 0;
  while (total < sizeof(header)) {
    const ssize_t bytes_read = ::read(fd, header + total, sizeof(header) - total);
    if (bytes_read > 0) {
      total += static_cast<size_t>(bytes_read);
      continue;
    }
    if (bytes_read < 0 && errno == EINTR) {
      continue;
    }
    break;
  }
  close(fd);

  if (total < sizeof(header)) {
    return false;
  }
  if (header[0] != 0x7F || header[1] != 'E' || header[2] != 'L' || header[3] != 'F') {
    return false;
  }

  return header[4] == 2;
}

std::string memory::get_process_path(void *process) {
  const auto pid = reinterpret_cast<uintptr_t>(process);
  const auto path = "/proc/" + std::to_string(pid) + "/exe";
  char buf[PATH_MAX];
  const auto len = readlink(path.c_str(), buf, sizeof(buf) - 1);
  if (len != -1) {
    buf[len] = '\0';
    return std::string(buf);
  }
  return "";
}

std::string memory::get_process_command_line(void *process) {
  const auto pid = reinterpret_cast<uintptr_t>(process);
  auto cmdline = read_file("/proc/" + std::to_string(pid) + "/cmdline");

  if (cmdline.empty()) {
    return "";
  }

  std::replace(cmdline.begin(), cmdline.end(), '\0', ' ');

  if (!cmdline.empty() && cmdline.back() == ' ') {
    cmdline.pop_back();
  }

  return cmdline;
}

std::string memory::get_process_cwd(void *process) {
  const auto pid = reinterpret_cast<uintptr_t>(process);
  const auto path = "/proc/" + std::to_string(pid) + "/cwd";
  char buf[PATH_MAX];
  const auto len = readlink(path.c_str(), buf, sizeof(buf) - 1);
  if (len != -1) {
    buf[len] = '\0';
    return std::string(buf);
  }
  return "";
}

bool memory::read_buffer(void *process, uintptr_t address, std::size_t size, uint8_t *buffer) {
  const auto pid = reinterpret_cast<uintptr_t>(process);

  iovec local_iov{buffer, size};
  iovec remote_iov{reinterpret_cast<void *>(address), size};

  const auto result_size = process_vm_readv(pid, &local_iov, 1, &remote_iov, 1, 0);

  const auto success = result_size == size;

  if (!success && errno == EPERM) {
    logger::println("failed to read address {:x} of size {:x}", address, size);
    logger::println("Consider running with sudo or using setcap:");
    logger::println("  sudo /path/to/tosu");
    logger::println("  sudo setcap cap_sys_ptrace=eip /path/to/tosu");
  }

  return success;
}

std::vector<MemoryRegion> memory::query_regions(void *process) {
  std::vector<MemoryRegion> regions;

  const auto pid = reinterpret_cast<uintptr_t>(process);
  const auto maps_path = "/proc/" + std::to_string(pid) + "/maps";
  FILE *maps_file = std::fopen(maps_path.c_str(), "r");
  if (!maps_file) {
    return regions;
  }

  char *line = nullptr;
  size_t line_cap = 0;
  ssize_t line_len = 0;
  while ((line_len = getline(&line, &line_cap, maps_file)) != -1) {
    const char *line_end = line + line_len;
    const char *space = static_cast<const char *>(std::memchr(line, ' ', static_cast<size_t>(line_len)));
    if (!space) {
      continue;
    }

    const char *dash = static_cast<const char *>(std::memchr(line, '-', static_cast<size_t>(space - line)));
    if (!dash) {
      continue;
    }

    uintptr_t start_address = 0;
    const auto [start_ptr, start_ec] = std::from_chars(line, dash, start_address, 16);
    if (start_ec != std::errc() || start_ptr != dash) {
      continue;
    }

    uintptr_t end_address = 0;
    const auto [end_ptr, end_ec] = std::from_chars(dash + 1, space, end_address, 16);
    if (end_ec != std::errc() || end_ptr != space || end_address <= start_address) {
      continue;
    }

    const char *protections = space + 1;
    if (protections + 2 > line_end) {
      continue;
    }

    if (protections[0] == 'r' && protections[1] == 'w') {
      regions.push_back(MemoryRegion{start_address, static_cast<size_t>(end_address - start_address)});
    }
  }

  std::free(line);
  std::fclose(maps_file);
  return regions;
}

void *memory::get_foreground_window_process() {
  return 0;
}

#endif

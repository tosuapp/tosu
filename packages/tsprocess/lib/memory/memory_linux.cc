#ifdef __unix__
#include <dirent.h>
#include <fcntl.h>
#include <sys/stat.h>
#include <sys/uio.h>
#include <unistd.h>
#include <algorithm>
#include <array>
#include <cerrno>
#include <charconv>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <memory>
#include <string>
#include <string_view>
#include <vector>
#include "../logger.h"
#include "memory.h"

namespace {

struct ScopedFd {
  explicit ScopedFd(int descriptor) : fd(descriptor) {}

  ~ScopedFd() {
    if (fd != -1) {
      ::close(fd);
    }
  }

  ScopedFd(const ScopedFd &) = delete;
  ScopedFd &operator=(const ScopedFd &) = delete;

  int fd;
};

struct FileCloser {
  void operator()(FILE *file) const noexcept {
    if (file) {
      std::fclose(file);
    }
  }
};

using UniqueFile = std::unique_ptr<FILE, FileCloser>;

struct DirCloser {
  void operator()(DIR *dir) const noexcept {
    if (dir) {
      ::closedir(dir);
    }
  }
};

using UniqueDir = std::unique_ptr<DIR, DirCloser>;

struct ScopedLineBuffer {
  ScopedLineBuffer() = default;

  ~ScopedLineBuffer() {
    std::free(ptr);
  }

  ScopedLineBuffer(const ScopedLineBuffer &) = delete;
  ScopedLineBuffer &operator=(const ScopedLineBuffer &) = delete;

  char *ptr = nullptr;
  size_t capacity = 0;
};

std::string read_file(const std::string &path) {
  std::string content;

  const ScopedFd fd(::open(path.c_str(), O_RDONLY | O_CLOEXEC));
  if (fd.fd == -1) {
    return content;
  }

  std::array<char, 4096> buffer;
  while (true) {
    const ssize_t bytes_read = ::read(fd.fd, buffer.data(), buffer.size());
    if (bytes_read > 0) {
      content.append(buffer.data(), static_cast<size_t>(bytes_read));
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

  return content;
}

}  // namespace

std::vector<uint32_t> memory::find_processes(const std::vector<std::string> &process_names) {
  std::vector<uint32_t> process_ids;
  const UniqueDir dir(::opendir("/proc"));
  if (dir) {
    std::string comm_path;
    comm_path.reserve(32);

    dirent *entry;
    while ((entry = ::readdir(dir.get())) != nullptr) {
      if (entry->d_type != DT_DIR) {
        continue;
      }

      const std::string_view pid_sv(entry->d_name);
      uint32_t pid = 0;
      const auto [ptr, ec] = std::from_chars(pid_sv.data(), pid_sv.data() + pid_sv.size(), pid);
      if (ec != std::errc() || ptr != pid_sv.data() + pid_sv.size()) {
        continue;
      }

      comm_path.assign("/proc/");
      comm_path.append(pid_sv.data(), pid_sv.size());
      comm_path.append("/comm");
      const auto comm = read_file(comm_path);
      if (comm.empty()) {
        continue;
      }
      // Check if the process name matches any in the provided list
      for (const auto &process_name : process_names) {
        if (comm.find(process_name) != std::string::npos) {
          process_ids.push_back(pid);
          break;
        }
      }
    }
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

  const ScopedFd fd(::open(exe_path.c_str(), O_RDONLY | O_CLOEXEC));
  if (fd.fd == -1) {
    return false;
  }

  std::array<unsigned char, 5> header{};
  size_t total = 0;
  while (total < header.size()) {
    const ssize_t bytes_read = ::read(fd.fd, header.data() + total, header.size() - total);
    if (bytes_read > 0) {
      total += static_cast<size_t>(bytes_read);
      continue;
    }
    if (bytes_read < 0 && errno == EINTR) {
      continue;
    }
    break;
  }

  if (total < header.size()) {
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
  const UniqueFile maps_file(std::fopen(maps_path.c_str(), "re"));
  if (!maps_file) {
    return regions;
  }

  ScopedLineBuffer line;
  ssize_t line_len = 0;
  while ((line_len = ::getline(&line.ptr, &line.capacity, maps_file.get())) != -1) {
    const std::string_view sv(line.ptr, static_cast<size_t>(line_len));
    const auto space_pos = sv.find(' ');
    if (space_pos == std::string_view::npos || !sv.substr(space_pos + 1).starts_with("rw")) {
      continue;
    }

    const auto addr_range = sv.substr(0, space_pos);
    const auto dash_pos = addr_range.find('-');
    if (dash_pos == std::string_view::npos) {
      continue;
    }

    const auto start_sv = addr_range.substr(0, dash_pos);
    const auto end_sv = addr_range.substr(dash_pos + 1);
    uintptr_t start_address = 0;
    uintptr_t end_address = 0;
    const auto [s_ptr, s_ec] =
        std::from_chars(start_sv.data(), start_sv.data() + start_sv.size(), start_address, 16);
    const auto [e_ptr, e_ec] =
        std::from_chars(end_sv.data(), end_sv.data() + end_sv.size(), end_address, 16);
    if (s_ec != std::errc() || s_ptr != start_sv.data() + start_sv.size() || e_ec != std::errc() ||
        e_ptr != end_sv.data() + end_sv.size() || end_address <= start_address) {
      continue;
    }

    regions.push_back(MemoryRegion{start_address, static_cast<size_t>(end_address - start_address)});
  }

  return regions;
}

void *memory::get_foreground_window_process() {
  return 0;
}

#endif

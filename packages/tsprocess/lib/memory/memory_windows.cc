#if defined(WIN32) || defined(_WIN32)

// clang-format off
#include <Windows.h>
#include <Psapi.h>
// clang-format on

#include <tlhelp32.h>
#include <winnt.h>
#include <winternl.h>
#include <iostream>
#include <memory>
#include <string>
#include <vector>
#include "memory.h"

#pragma comment(lib, "Psapi.lib")
#pragma comment(lib, "ntdll.lib")

namespace {

struct HandleCloser {
  void operator()(void *handle) const noexcept {
    if (handle && handle != INVALID_HANDLE_VALUE) {
      CloseHandle(handle);
    }
  }
};

using UniqueHandle = std::unique_ptr<void, HandleCloser>;

}  // namespace

bool memory::read_buffer(void *process, uintptr_t address, std::size_t size, uint8_t *buffer) {
  return ReadProcessMemory(process, reinterpret_cast<void *>(address), buffer, size, 0) == 1;
}

std::vector<MemoryRegion> memory::query_regions(void *process) {
  std::vector<MemoryRegion> regions;

  MEMORY_BASIC_INFORMATION info;
  for (uint8_t *address = 0; VirtualQueryEx(process, address, &info, sizeof(info)) != 0; address += info.RegionSize) {
    if ((info.State & MEM_COMMIT) == 0 || (info.Protect & (PAGE_READWRITE | PAGE_EXECUTE_READWRITE)) == 0) {
      continue;
    }

    regions.push_back(MemoryRegion{reinterpret_cast<uintptr_t>(info.BaseAddress), info.RegionSize});
  }

  return regions;
}

std::vector<uint32_t> memory::find_processes(const std::vector<std::string> &process_names) {
  PROCESSENTRY32 processEntry;
  processEntry.dwSize = sizeof(PROCESSENTRY32);

  std::vector<uint32_t> processes;

  HANDLE raw_snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  if (raw_snapshot == INVALID_HANDLE_VALUE) {
    return processes;
  }
  const UniqueHandle snapshot(raw_snapshot);

  if (Process32First(snapshot.get(), &processEntry)) {
    do {
      for (const auto &process_name : process_names) {
        if (process_name == processEntry.szExeFile) {
          processes.push_back(processEntry.th32ProcessID);
        }
      }
    } while (Process32Next(snapshot.get(), &processEntry));
  }

  return processes;
}

void *memory::open_process(uint32_t id) {
  return OpenProcess(PROCESS_VM_READ | PROCESS_QUERY_INFORMATION, FALSE, id);
}

void memory::close_handle(void *handle) {
  CloseHandle(handle);
}

bool memory::is_process_exist(void *handle) {
  DWORD returnCode{};
  if (GetExitCodeProcess(handle, &returnCode)) {
    return returnCode == STILL_ACTIVE;
  }
  return false;
}

// Returns the process creation time as unix epoch milliseconds, or 0 on failure.
uint64_t memory::get_process_start_time(void *handle) {
  FILETIME creation{}, exit{}, kernel{}, user{};
  if (!GetProcessTimes(handle, &creation, &exit, &kernel, &user)) {
    return 0;
  }

  ULARGE_INTEGER ticks;
  ticks.LowPart = creation.dwLowDateTime;
  ticks.HighPart = creation.dwHighDateTime;

  // FILETIME counts 100ns intervals since 1601-01-01. 116444736000000000 is the
  // interval count between 1601 and the unix epoch (1970-01-01).
  constexpr uint64_t epochDelta = 116444736000000000ULL;
  if (ticks.QuadPart < epochDelta) {
    return 0;
  }

  return (ticks.QuadPart - epochDelta) / 10000ULL;
}

bool memory::is_process_64bit(uint32_t id) {
  HANDLE raw_process = OpenProcess(PROCESS_VM_READ | PROCESS_QUERY_INFORMATION, FALSE, id);
  if (!raw_process) {
    return false;
  }
  const UniqueHandle process_handle(raw_process);
  BOOL is_wow64 = FALSE;

  if (!IsWow64Process(process_handle.get(), &is_wow64)) {
    DWORD error = GetLastError();
    std::cerr << "Failed to determine process bitness, error: " << error << std::endl;
    return false;
  }

  return !is_wow64;
}

std::string memory::get_process_path(void *handle) {
  if (!handle) return {};

  wchar_t buffer[MAX_PATH];
  DWORD len = GetModuleFileNameExW(static_cast<HANDLE>(handle), nullptr, buffer, MAX_PATH);
  if (len == 0) return {};

  int size_needed = WideCharToMultiByte(CP_UTF8, 0, buffer, len, nullptr, 0, nullptr, nullptr);
  std::string result(size_needed, 0);
  WideCharToMultiByte(CP_UTF8, 0, buffer, len, &result[0], size_needed, nullptr, nullptr);

  return result;
}

std::string memory::get_process_cwd(void *process) {
  return "";
}

std::string memory::get_process_command_line(void *process) {
  std::string commandLine;

  PROCESS_BASIC_INFORMATION pbi = {};
  NTSTATUS status = NtQueryInformationProcess(process, ProcessBasicInformation, &pbi, sizeof(pbi), NULL);
  if (status != 0) {
    std::cerr << "failed to query the process, error: " << status << std::endl;
  } else {
    PEB peb = {};
    if (!ReadProcessMemory(process, pbi.PebBaseAddress, &peb, sizeof(peb), NULL)) {
      DWORD err = GetLastError();
      std::cerr << "failed to read the process PEB, error: " << err << std::endl;
    } else {
      RTL_USER_PROCESS_PARAMETERS params = {};
      if (!ReadProcessMemory(process, peb.ProcessParameters, &params, sizeof(params), NULL)) {
        DWORD err = GetLastError();
        std::cerr << "failed to read the process params, error: " << err << std::endl;
      } else {
        UNICODE_STRING &commandLineArgs = params.CommandLine;
        std::vector<WCHAR> buffer(commandLineArgs.Length / sizeof(WCHAR));
        if (!ReadProcessMemory(process, commandLineArgs.Buffer, buffer.data(), commandLineArgs.Length, NULL)) {
          DWORD err = GetLastError();
          std::cerr << "failed to read the process command line, error: " << err << std::endl;
        } else {
          commandLine = std::string(buffer.begin(), buffer.end());
        }
      }
    }
  }

  return commandLine;
}

void *memory::get_foreground_window_process() {
  DWORD process_id;

  GetWindowThreadProcessId(GetForegroundWindow(), &process_id);

  return reinterpret_cast<void *>(process_id);
}

#endif

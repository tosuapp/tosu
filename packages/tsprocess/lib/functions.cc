#include <napi.h>
#include <algorithm>
#include <atomic>
#include <exception>
#include <format>
#include <memory>
#include <string>
#include <thread>
#include <vector>
#include "logger.h"
#include "memory/memory.h"

#if defined(WIN32) || defined(_WIN32)
#include <Windows.h>
#include <TlHelp32.h>
#endif

namespace {

intptr_t get_intptr_value(Napi::Value address_value, Napi::Value bitness_value) {
  const auto bitness = bitness_value.As<Napi::Number>().Int32Value();
  const auto address_number = address_value.As<Napi::Number>();

  return bitness == 64 ? static_cast<intptr_t>(address_number.Int64Value())
                       : static_cast<intptr_t>(address_number.Uint32Value());
}

#if defined(WIN32) || defined(_WIN32)
struct HandleCloser {
  void operator()(void *handle) const noexcept {
    if (handle && handle != INVALID_HANDLE_VALUE) {
      CloseHandle(handle);
    }
  }
};

using UniqueHandle = std::unique_ptr<void, HandleCloser>;

// Opts a process out of Windows power throttling (EcoQoS).
bool set_power_throttling_opt_out(HANDLE process) {
  PROCESS_POWER_THROTTLING_STATE state{};
  state.Version = PROCESS_POWER_THROTTLING_CURRENT_VERSION;
  state.ControlMask = PROCESS_POWER_THROTTLING_EXECUTION_SPEED | PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION;
  state.StateMask = 0;

  if (SetProcessInformation(process, ProcessPowerThrottling, &state, sizeof(state))) {
    return true;
  }

  state.ControlMask = PROCESS_POWER_THROTTLING_EXECUTION_SPEED;
  return SetProcessInformation(process, ProcessPowerThrottling, &state, sizeof(state)) != 0;
}

uint64_t get_process_creation_time(HANDLE process) {
  FILETIME creation{}, exit{}, kernel{}, user{};
  if (!GetProcessTimes(process, &creation, &exit, &kernel, &user)) {
    return 0;
  }

  return (static_cast<uint64_t>(creation.dwHighDateTime) << 32) | creation.dwLowDateTime;
}
#endif

}  // namespace

Napi::Value read_byte(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 3) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto address = get_intptr_value(args[2], args[1]);

  auto result = memory::read<int8_t>(handle, address);
  if (!std::get<1>(result)) {
    Napi::TypeError::New(env, std::format("Couldn't read byte at {:x}", address)).ThrowAsJavaScriptException();
    return env.Null();
  }
  return Napi::Number::New(env, std::get<0>(result));
}

Napi::Value read_short(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 3) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto address = get_intptr_value(args[2], args[1]);

  auto result = memory::read<int16_t>(handle, address);
  if (!std::get<1>(result)) {
    Napi::TypeError::New(env, std::format("Couldn't read short at {:x}", address)).ThrowAsJavaScriptException();
    return env.Null();
  }
  return Napi::Number::New(env, std::get<0>(result));
}

Napi::Value read_int(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 3) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto address = get_intptr_value(args[2], args[1]);

  auto result = memory::read<int32_t>(handle, address);
  if (!std::get<1>(result)) {
    Napi::TypeError::New(env, std::format("Couldn't read int at {:x}", address)).ThrowAsJavaScriptException();
    return env.Null();
  }
  return Napi::Number::New(env, std::get<0>(result));
}

Napi::Value read_uint(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 3) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto address = get_intptr_value(args[2], args[1]);

  auto result = memory::read<uint32_t>(handle, address);
  if (!std::get<1>(result)) {
    Napi::TypeError::New(env, std::format("Couldn't read uint at {:x}", address)).ThrowAsJavaScriptException();
    return env.Null();
  }
  return Napi::Number::New(env, std::get<0>(result));
}

Napi::Value read_float(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 3) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto address = get_intptr_value(args[2], args[1]);

  auto result = memory::read<float>(handle, address);
  if (!std::get<1>(result)) {
    Napi::TypeError::New(env, std::format("Couldn't read float at {:x}", address)).ThrowAsJavaScriptException();
    return env.Null();
  }
  return Napi::Number::New(env, std::get<0>(result));
}

Napi::Value read_long(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 3) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto address = get_intptr_value(args[2], args[1]);

  auto result = memory::read<int64_t>(handle, address);
  if (!std::get<1>(result)) {
    Napi::TypeError::New(env, std::format("Couldn't read long at {:x}", address)).ThrowAsJavaScriptException();
    return env.Null();
  }
  return Napi::Number::New(env, std::get<0>(result));
}

Napi::Value read_double(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();

  if (args.Length() < 3) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto address = get_intptr_value(args[2], args[1]);

  auto result = memory::read<double>(handle, address);
  if (!std::get<1>(result)) {
    Napi::TypeError::New(env, std::format("Couldn't read double at {:x}", address)).ThrowAsJavaScriptException();
    return env.Null();
  }
  return Napi::Number::New(env, std::get<0>(result));
}

Napi::Value scan_sync(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 4) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto signature_buffer = args[1].As<Napi::Uint8Array>();
  auto mask_buffer = args[2].As<Napi::Uint8Array>();
  auto non_zero_mask = args[3].As<Napi::Boolean>().Value();

  auto signature = std::vector<uint8_t>(signature_buffer.ByteLength());
  memcpy(signature.data(), signature_buffer.Data(), signature_buffer.ByteLength());

  auto mask = std::vector<uint8_t>(mask_buffer.ByteLength());
  memcpy(mask.data(), mask_buffer.Data(), mask_buffer.ByteLength());

  auto result = memory::find_pattern(handle, signature, mask, non_zero_mask);

  if (!result) {
    Napi::TypeError::New(env, "Couldn't find signature").ThrowAsJavaScriptException();

    return env.Null();
  }

  return Napi::Number::New(env, result);
}

Napi::Value batch_scan(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 2) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto pattern_array = args[1].As<Napi::Array>();

  std::vector<Pattern> patterns;

  for (size_t i = 0; i < pattern_array.Length(); i++) {
    Pattern pattern;

    auto iter_obj = pattern_array.Get(i).As<Napi::Object>();
    auto signature = iter_obj.Get("signature").As<Napi::Uint8Array>();
    auto mask = iter_obj.Get("mask").As<Napi::Uint8Array>();
    auto non_zero_mask = iter_obj.Get("nonZeroMask").As<Napi::Boolean>().Value();

    pattern.index = i;
    pattern.signature = std::span<uint8_t>(reinterpret_cast<uint8_t *>(signature.Data()), signature.ByteLength());
    pattern.mask = std::span<uint8_t>(reinterpret_cast<uint8_t *>(mask.Data()), mask.ByteLength());
    pattern.non_zero_mask = non_zero_mask;
    pattern.found = false;

    patterns.push_back(pattern);
  }

  auto result = memory::batch_find_pattern(handle, patterns);
  auto result_array = Napi::Array::New(env, result.size());

  for (size_t i = 0; i < result.size(); i++) {
    auto obj = Napi::Object::New(env);
    obj.Set("index", Napi::Number::New(env, result[i].index));
    obj.Set("address", Napi::Number::New(env, result[i].address));

    result_array.Set(i, obj);
  }

  return result_array;
}

Napi::Value read_buffer(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 4) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto address = get_intptr_value(args[2], args[1]);
  auto size = args[3].As<Napi::Number>().Uint32Value();
  std::vector<uint8_t> data(size);
  auto result = memory::read_buffer(handle, address, size, data.data());

  if (!result) {
    Napi::TypeError::New(env, std::format("Couldn't read buffer at {:x}", address)).ThrowAsJavaScriptException();

    return env.Null();
  }

  return Napi::Buffer<uint8_t>::Copy(env, data.data(), size);
}

static std::atomic<bool> scanning{false};

Napi::Value scan(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 5) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto signature = args[1].As<Napi::Uint8Array>();
  auto mask = args[2].As<Napi::Uint8Array>();
  auto callback = args[3].As<Napi::Function>();
  auto non_zero_mask = args[4].As<Napi::Boolean>().Value();

  auto signature_data = signature.Data();
  auto signature_length = signature.ByteLength();
  auto mask_data = mask.Data();
  auto mask_length = mask.ByteLength();

  bool expected = false;
  if (!scanning.compare_exchange_strong(expected, true)) {
    return env.Undefined();
  }

  Napi::ThreadSafeFunction tsfn;
  try {
    tsfn = Napi::ThreadSafeFunction::New(env, callback, "tsfn", 0, 1);
  } catch (...) {
    scanning.store(false);
    throw;
  }

  try {
    std::thread(
      [handle, signature_data, signature_length, mask_data, mask_length, non_zero_mask](
        Napi::ThreadSafeFunction tsfn
      ) {
        try {
          auto signature = std::vector<uint8_t>(signature_length);
          memcpy(signature.data(), signature_data, signature_length);

          auto mask = std::vector<uint8_t>(mask_length);
          memcpy(mask.data(), mask_data, mask_length);

          const auto result = memory::find_pattern(handle, signature, mask, non_zero_mask);
          scanning.store(false);

          const auto status = tsfn.BlockingCall([result, tsfn](Napi::Env env, Napi::Function jsCallback) {
            struct ReleaseGuard {
              const Napi::ThreadSafeFunction &tsfn;
              ~ReleaseGuard() {
                tsfn.Release();
              }
            } release{tsfn};

            jsCallback.Call({Napi::Number::From(env, result)});
          });

          if (status != napi_ok) {
            tsfn.Release();
          }
        } catch (...) {
          scanning.store(false);
          tsfn.Release();
        }
      },
      tsfn
    )
      .detach();
  } catch (...) {
    scanning.store(false);
    tsfn.Release();
    throw;
  }

  return env.Undefined();
}

Napi::Value scan_all(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 4) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto signature_buffer = args[1].As<Napi::Uint8Array>();
  auto mask_buffer = args[2].As<Napi::Uint8Array>();
  auto non_zero_mask = args[3].As<Napi::Boolean>().Value();

  auto signature = std::vector<uint8_t>(signature_buffer.ByteLength());
  memcpy(signature.data(), signature_buffer.Data(), signature_buffer.ByteLength());

  auto mask = std::vector<uint8_t>(mask_buffer.ByteLength());
  memcpy(mask.data(), mask_buffer.Data(), mask_buffer.ByteLength());

  const auto results = memory::find_pattern_all(handle, signature, mask, non_zero_mask);

  auto result_array = Napi::Array::New(env, results.size());
  for (size_t i = 0; i < results.size(); i++) {
    result_array.Set(i, Napi::Number::New(env, static_cast<double>(results[i])));
  }

  return result_array;
}

Napi::Value find_processes(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 1) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  Napi::Array process_array = args[0].As<Napi::Array>();
  std::vector<std::string> process_names;

  for (size_t i = 0; i < process_array.Length(); i++) {
    Napi::Value value = process_array[i];
    if (value.IsString()) {
      std::string name = value.As<Napi::String>().Utf8Value();
      process_names.push_back(name);
    }
  }

  auto processes = memory::find_processes(process_names);

  auto arr = Napi::Array::New(env, processes.size());
  for (size_t i = 0; i < processes.size(); i++) {
    arr.Set(i, processes[i]);
  }

  return arr;
}

Napi::Value open_process(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 1) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto process_id = args[0].As<Napi::Number>().Int64Value();
  return Napi::Number::New(env, reinterpret_cast<uint64_t>(memory::open_process(process_id)));
}

Napi::Value close_handle(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 1) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());

  memory::close_handle(handle);

  return env.Undefined();
}

Napi::Value is_process_exist(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 1) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  return Napi::Boolean::New(env, memory::is_process_exist(handle));
}

Napi::Value is_process_64bit(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 1) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto process_id = args[0].As<Napi::Number>().Int64Value();
  return Napi::Boolean::New(env, memory::is_process_64bit(process_id));
}

Napi::Value get_process_start_time(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 1) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  return Napi::Number::New(env, static_cast<double>(memory::get_process_start_time(handle)));
}

Napi::Value get_process_path(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 1) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  return Napi::String::From(env, memory::get_process_path(handle));
}

Napi::Value get_process_command_line(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 1) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  auto handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());

  auto command_line = memory::get_process_command_line(handle);

  return Napi::String::New(env, command_line);
}
Napi::Value read_csharp_string(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();

  if (args.Length() < 3) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  void *handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());
  auto bitness = args[1].As<Napi::Number>().Int32Value();
  auto address = get_intptr_value(args[2], args[1]);

  if (address == 0) {
    return Napi::String::New(env, "");
  }

  auto offset = bitness == 32 ? 4 : 8;

  auto [string_length, length_success] = memory::read<int>(handle, address + offset);
  if (!length_success) {
#ifdef _WIN32
    auto error_str = std::format(
      "Couldn't read C# string length (base: {:x}, length: {:x}, last error: {})", address, address + sizeof(int), GetLastError()
    );
#else
    auto error_str = std::format("Couldn't read C# string length (base: {:x})", address);
#endif
    Napi::TypeError::New(env, error_str.c_str()).ThrowAsJavaScriptException();
    return env.Null();
  }

  if (string_length <= 0 || string_length >= 4096) {
    return Napi::String::New(env, "");
  }

  std::vector<wchar_t> string_buffer(string_length * 2);
  auto string_success = memory::read_buffer(
    handle, address + offset + 4, string_length * sizeof(wchar_t), reinterpret_cast<uint8_t *>(string_buffer.data())
  );

  if (!string_success) {
    Napi::TypeError::New(env, "Couldn't read C# string data").ThrowAsJavaScriptException();
    return env.Null();
  }

  return Napi::String::New(env, reinterpret_cast<const char16_t *>(string_buffer.data()), string_length);
}

Napi::Value disable_power_throttling(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() > 0) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }
#if defined(WIN32) || defined(_WIN32)
  SetPriorityClass(GetCurrentProcess(), HIGH_PRIORITY_CLASS);

  const bool throttling_disabled = set_power_throttling_opt_out(GetCurrentProcess());

  using NtQueryTimerResolution_t =
    NTSTATUS(WINAPI *)(PULONG MinimumResolution, PULONG MaximumResolution, PULONG CurrentResolution);
  using NtSetTimerResolution_t =
    NTSTATUS(WINAPI *)(ULONG DesiredResolution, BOOLEAN SetResolution, PULONG CurrentResolution);

  const auto ntdll = GetModuleHandleA("ntdll.dll");
  if (ntdll) {
    const auto nt_query_timer_resolution = (NtQueryTimerResolution_t)GetProcAddress(ntdll, "NtQueryTimerResolution");
    const auto nt_set_timer_resolution = (NtSetTimerResolution_t)GetProcAddress(ntdll, "NtSetTimerResolution");

    if (nt_query_timer_resolution && nt_set_timer_resolution) {
      ULONG min_res, max_res, curr_res;
      if (nt_query_timer_resolution(&min_res, &max_res, &curr_res) == 0) {
        nt_set_timer_resolution(max_res, TRUE, &curr_res);
      }
    }
  }

  return Napi::Boolean::From(env, throttling_disabled);
#else
  return Napi::Boolean::From(env, true);
#endif
}

Napi::Value disable_power_throttling_for_process_tree(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() < 1 || !args[0].IsNumber()) {
    Napi::TypeError::New(env, "Expected a numeric PID").ThrowAsJavaScriptException();
    return env.Null();
  }

#if defined(WIN32) || defined(_WIN32)
  const uint32_t root_pid = args[0].As<Napi::Number>().Uint32Value();
  if (root_pid == 0) {
    return Napi::Number::From(env, 0);
  }

  HANDLE raw_snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  if (raw_snapshot == INVALID_HANDLE_VALUE) {
    return Napi::Number::From(env, 0);
  }
  const UniqueHandle snapshot(raw_snapshot);

  struct ProcessEntry {
    uint32_t pid;
    uint32_t parent_pid;
  };

  std::vector<ProcessEntry> entries;
  PROCESSENTRY32 entry{};
  entry.dwSize = sizeof(entry);
  if (Process32First(snapshot.get(), &entry)) {
    do {
      entries.push_back({entry.th32ProcessID, entry.th32ParentProcessID});
    } while (Process32Next(snapshot.get(), &entry));
  }

  const bool root_exists = std::any_of(entries.begin(), entries.end(), [root_pid](const ProcessEntry &process) {
    return process.pid == root_pid;
  });
  if (!root_exists) {
    return Napi::Number::From(env, 0);
  }

  HANDLE raw_root = OpenProcess(PROCESS_SET_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, root_pid);
  if (!raw_root) {
    return Napi::Number::From(env, 0);
  }
  const UniqueHandle root(raw_root);
  const uint64_t root_creation_time = get_process_creation_time(root.get());
  if (root_creation_time == 0) {
    return Napi::Number::From(env, 0);
  }

  struct PendingProcess {
    uint32_t pid;
    uint64_t creation_time;
  };

  uint32_t disabled_count = 0;
  if (set_power_throttling_opt_out(root.get())) {
    disabled_count++;
  }

  std::vector<PendingProcess> pending{{root_pid, root_creation_time}};
  std::vector<uint32_t> visited{root_pid};
  while (!pending.empty()) {
    const auto parent = pending.back();
    pending.pop_back();

    for (const auto &process : entries) {
      if (process.parent_pid != parent.pid) {
        continue;
      }
      if (std::find(visited.begin(), visited.end(), process.pid) != visited.end()) {
        continue;
      }
      visited.push_back(process.pid);

      HANDLE raw_child = OpenProcess(PROCESS_SET_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION, FALSE, process.pid);
      if (!raw_child) {
        continue;
      }
      const UniqueHandle child(raw_child);
      const uint64_t child_creation_time = get_process_creation_time(child.get());
      if (child_creation_time == 0 || child_creation_time < parent.creation_time) {
        continue;
      }

      if (set_power_throttling_opt_out(child.get())) {
        disabled_count++;
      }
      pending.push_back({process.pid, child_creation_time});
    }
  }

  return Napi::Number::From(env, disabled_count);
#else
  return Napi::Number::From(env, 0);
#endif
}

Napi::Value get_process_cwd(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() > 1) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  void *handle = reinterpret_cast<void *>(args[0].As<Napi::Number>().Int64Value());

  return Napi::Number::From(env, memory::get_process_cwd(handle));
}

Napi::Value get_foreground_window_process(const Napi::CallbackInfo &args) {
  Napi::Env env = args.Env();
  if (args.Length() > 0) {
    Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
    return env.Null();
  }

  return Napi::Number::From(env, reinterpret_cast<uintptr_t>(memory::get_foreground_window_process()));
}

Napi::Object init(Napi::Env env, Napi::Object exports) {
  exports["readByte"] = Napi::Function::New(env, read_byte);
  exports["readShort"] = Napi::Function::New(env, read_short);
  exports["readInt"] = Napi::Function::New(env, read_int);
  exports["readUInt"] = Napi::Function::New(env, read_uint);
  exports["readFloat"] = Napi::Function::New(env, read_float);
  exports["readLong"] = Napi::Function::New(env, read_long);
  exports["readDouble"] = Napi::Function::New(env, read_double);
  exports["readBuffer"] = Napi::Function::New(env, read_buffer);
  exports["readCSharpString"] = Napi::Function::New(env, read_csharp_string);
  exports["scanSync"] = Napi::Function::New(env, scan_sync);
  exports["scan"] = Napi::Function::New(env, scan);
  exports["scanAll"] = Napi::Function::New(env, scan_all);
  exports["batchScan"] = Napi::Function::New(env, batch_scan);
  exports["openProcess"] = Napi::Function::New(env, open_process);
  exports["closeHandle"] = Napi::Function::New(env, close_handle);
  exports["findProcesses"] = Napi::Function::New(env, find_processes);
  exports["isProcessExist"] = Napi::Function::New(env, is_process_exist);
  exports["getProcessStartTime"] = Napi::Function::New(env, get_process_start_time);
  exports["isProcess64bit"] = Napi::Function::New(env, is_process_64bit);
  exports["getProcessPath"] = Napi::Function::New(env, get_process_path);
  exports["getProcessCommandLine"] = Napi::Function::New(env, get_process_command_line);
  exports["getProcessCwd"] = Napi::Function::New(env, get_process_cwd);
  exports["getForegroundWindowProcess"] = Napi::Function::New(env, get_foreground_window_process);
  exports["disablePowerThrottling"] = Napi::Function::New(env, disable_power_throttling);
  exports["disablePowerThrottlingForProcessTree"] =
    Napi::Function::New(env, disable_power_throttling_for_process_tree);

  return exports;
}

NODE_API_MODULE(addon, init)

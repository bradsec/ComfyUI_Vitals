"""Host telemetry without torch, subprocesses, or a sampling loop."""

import time

import psutil


class Collector:
    """Call from one worker thread to preserve psutil's CPU baseline."""

    def __init__(self):
        self.last_sample = None
        self.nvml = None
        self.initialized = False
        self.devices = []
        self.gpu_status = "GPU monitoring unavailable"

    def _initialize_gpu(self):
        try:
            import pynvml
        except ModuleNotFoundError as exc:
            if exc.name != "pynvml":
                raise
            self.initialized = True
            self.gpu_status = "Install nvidia-ml-py for NVIDIA GPU monitoring"
            return
        self.initialized = True
        try:
            pynvml.nvmlInit()
        except pynvml.NVMLError:
            self.gpu_status = "NVIDIA driver unavailable; CPU and RAM remain available"
            return
        self.nvml = pynvml
        try:
            count = pynvml.nvmlDeviceGetCount()
        except pynvml.NVMLError:
            self.gpu_status = "Some NVIDIA devices could not be enumerated"
            return
        incomplete = False
        for index in range(count):
            try:
                handle = pynvml.nvmlDeviceGetHandleByIndex(index)
                name = pynvml.nvmlDeviceGetName(handle)
            except pynvml.NVMLError:
                incomplete = True
                continue
            if isinstance(name, bytes):
                name = name.decode("utf-8", errors="replace")
            self.devices.append((str(index), name, handle))
        if incomplete:
            self.gpu_status = "Some NVIDIA devices could not be enumerated"
        else:
            self.gpu_status = "NVIDIA physical devices, system-wide" if self.devices else "No NVIDIA GPUs found"

    def collect(self):
        now = time.monotonic()
        cpu = psutil.cpu_percent(interval=None)
        # The first reading, and readings across long pauses, are not live load.
        if self.last_sample is None or now - self.last_sample > 10:
            cpu = None
        self.last_sample = now
        ram = psutil.virtual_memory()
        if not self.initialized:
            self._initialize_gpu()
        gpus = []
        for device_id, name, handle in self.devices:
            gpu = dict(id=device_id, name=name, utilization=None,
                       memory_used=None, memory_total=None, temperature=None)
            try:
                gpu["utilization"] = self.nvml.nvmlDeviceGetUtilizationRates(handle).gpu
            except self.nvml.NVMLError:
                gpu["utilization"] = None
            try:
                memory = self.nvml.nvmlDeviceGetMemoryInfo(handle)
                gpu.update(memory_used=memory.used, memory_total=memory.total)
            except self.nvml.NVMLError:
                gpu["memory_used"] = None
            try:
                gpu["temperature"] = self.nvml.nvmlDeviceGetTemperature(handle, self.nvml.NVML_TEMPERATURE_GPU)
            except self.nvml.NVMLError:
                gpu["temperature"] = None
            gpus.append(gpu)
        return {
            "timestamp": time.time(), "cpu_percent": cpu,
            "ram": {"used": ram.total - ram.available, "total": ram.total, "percent": ram.percent},
            "gpus": gpus, "gpu_status": self.gpu_status,
        }

    def close(self):
        if self.nvml is not None:
            self.nvml.nvmlShutdown()
            self.nvml = None

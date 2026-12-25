"""¿Ve Vulkan la tarjeta desde aquí? Se ejecuta dentro del contenedor de Unreal y tarda un segundo. No instala nada."""
import ctypes as C

for n in ('libX11.so.6', 'libXext.so.6', 'libGLX_nvidia.so.0', 'libEGL_nvidia.so.0'):
    try: C.CDLL(n); print('bien  ', n)
    except OSError as e: print('FALLA ', n, '->', e)


class Info(C.Structure):       # VkInstanceCreateInfo
    _fields_ = [('tipo', C.c_int), ('sig', C.c_void_p), ('marcas', C.c_uint32), ('app', C.c_void_p), ('n1', C.c_uint32), ('capas', C.c_void_p), ('n2', C.c_uint32), ('ext', C.c_void_p)]


try:
    vk = C.CDLL('libvulkan.so.1'); i = C.c_void_p(); r = vk.vkCreateInstance(C.byref(Info(tipo=1)), None, C.byref(i)); print('crear Vulkan:', r, '(0 es bien; -9, no encuentra controlador)')
    if r == 0:
        n = C.c_uint32(); vk.vkEnumeratePhysicalDevices(i, C.byref(n), None); d = (C.c_void_p * n.value)(); vk.vkEnumeratePhysicalDevices(i, C.byref(n), d); print('tarjetas:', n.value)
        for x in d:
            b = (C.c_uint8 * 2048)(); vk.vkGetPhysicalDeviceProperties(C.c_void_p(x), b); v = int.from_bytes(bytes(b[0:4]), 'little'); print('  ', bytes(b[20:276]).split(b'\0')[0].decode(), f'Vulkan {v >> 22}.{v >> 12 & 1023}.{v & 4095}')
except OSError as e: print('FALLA  libvulkan ->', e)

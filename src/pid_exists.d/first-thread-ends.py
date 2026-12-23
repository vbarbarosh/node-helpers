# Ends its first thread, while another one runs on
import ctypes, threading, time
threading.Thread(target=time.sleep, args=(10,)).start()
ctypes.CDLL(None).pthread_exit(None)

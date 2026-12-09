"""Restart the container if supervisor cannot recover an application process."""
import os
import signal
from supervisor import childutils

childutils.listener.wait()
childutils.listener.ok()
os.kill(os.getppid(), signal.SIGTERM)

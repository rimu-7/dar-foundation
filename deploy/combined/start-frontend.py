"""Keep backend secrets out of the Next.js process environment."""
import os

allowed = {"PATH", "HOME", "PORT", "HOSTNAME", "NODE_ENV", "NEXT_TELEMETRY_DISABLED", "TZ", "HONO_INTERNAL_URL"}
environment = {key: value for key, value in os.environ.items() if key in allowed}
os.execve("/usr/local/bin/node", ["node", "server.js"], environment)

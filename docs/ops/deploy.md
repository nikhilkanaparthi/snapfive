# Deploying Snapbase to a test server

One Ubuntu server runs everything in Docker: website, API, worker, Postgres,
Redis, MinIO (photo storage) and Caddy (automatic HTTPS). Without a domain we
use **sslip.io** hostnames built from the server IP, e.g. for `139.59.10.20`:

| Hostname                      | Serves                                   |
| ----------------------------- | ---------------------------------------- |
| `app.139-59-10-20.sslip.io`   | website                                  |
| `api.139-59-10-20.sslip.io`   | API                                      |
| `files.139-59-10-20.sslip.io` | private photo storage (signed URLs only) |

Mode is **staging**: all security checks are on; payments use the simulator
and invite messages go to the worker's outbox (share links via "Copy link" /
"Open WhatsApp").

## 1. Create the server (DigitalOcean)

Droplet → Ubuntu 24.04 → region **Bangalore (BLR1)** → Basic, Regular,
**2 vCPU / 4 GB** → Authentication: **SSH key** (add the public key from this
Mac: `cat ~/.ssh/id_ed25519.pub`) → Create. Note the IP.

## 2. Prepare it (once)

```bash
ssh root@SERVER_IP 'bash -s' < infra/deploy/server-setup.sh
```

## 3. Deploy (and every update after)

```bash
bash infra/deploy/deploy.sh root@SERVER_IP
```

The first run generates `/srv/snap5/infra/deploy/.env.server` on the server
with random passwords; it never leaves the server.

## 4. Allow sign-in from the new address

Firebase console → Authentication → Settings → **Authorized domains** → add
`app.<ip-with-dashes>.sslip.io`.

## Day-2

```bash
ssh root@SERVER_IP
cd /srv/snap5
C="docker compose -f infra/deploy/docker-compose.yml --env-file infra/deploy/.env.server"
$C ps                      # what's running
$C logs -f api worker      # live logs
$C exec worker cat /tmp/outbox.log    # invite messages (staging)
ls /srv/snap5-backups      # nightly database backups (14 days)
```

## Moving to a real domain later

Point `app.`, `api.`, `files.` at the server, change the three `*_HOST`
values, `WEB_ORIGIN` and `S3_ENDPOINT` in `.env.server`, redeploy, and add the
new app hostname in Firebase.

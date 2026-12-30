# Backups and restores: the tools of the database's own version, ssh, restic and rclone.
FROM restic/restic:0.20.0 AS restic
FROM rclone/rclone:1.76.1 AS rclone
FROM postgres:19.0
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ca-certificates openssh-client \
  && rm -rf /var/lib/apt/lists/*
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
# 1000 is the user `node` of the app's image: a new volume takes its owner from the image that mounts it first.
RUN mkdir -p /data/files && chown 1000:1000 /data/files
WORKDIR /backup
COPY ops/backup ./
# The image's own entrypoint is for a database server.
ENTRYPOINT []
CMD ["bash", "loop.sh"]

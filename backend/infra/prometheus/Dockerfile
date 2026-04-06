FROM prom/prometheus:v2.47.0

# Copy configuration files into the image directly
# This avoids macOS volume mount permission issues for the Desktop folder
COPY prometheus.yml /etc/prometheus/prometheus.yml
COPY alerts.yml /etc/prometheus/alerts.yml

# Use the environment-provided config file location
ENTRYPOINT [ "/bin/prometheus" ]
CMD [ "--config.file=/etc/prometheus/prometheus.yml", \
      "--storage.tsdb.path=/prometheus", \
      "--web.enable-lifecycle" ]

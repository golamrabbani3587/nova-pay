FROM grafana/grafana:10.2.0

# Copy Grafana configuration files into the image directly
# This avoids macOS volume mount permission issues for the Desktop folder
COPY provisioning /etc/grafana/provisioning
COPY dashboards   /etc/grafana/dashboards

# Re-expose the port
EXPOSE 3000

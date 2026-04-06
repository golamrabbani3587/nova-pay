FROM nginx:latest
# Copy the custom nginx configuration into the image directly,
# avoiding the need for a volume mount which fails on macOS Desktop.
COPY nginx.conf /etc/nginx/nginx.conf

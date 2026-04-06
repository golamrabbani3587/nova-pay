FROM node:22.0.0

WORKDIR /app

# Handle network flakiness in npm
RUN npm config set fetch-retries 5 && \
    npm config set fetch-retry-mintimeout 20000 && \
    npm config set fetch-retry-maxtimeout 180000

# Copy shared package files first 
# (This ensures dependencies are cached even if service code changes)
COPY shared/package*.json ./shared/
WORKDIR /app/shared
RUN npm install --no-audit 

# Copy service package files
ARG SERVICE_NAME
WORKDIR /app/services/${SERVICE_NAME}
COPY services/${SERVICE_NAME}/package*.json ./
RUN npm install --no-audit 

# Now copy the actual source code (relying on .dockerignore to skip node_modules)
WORKDIR /app
COPY shared ./shared
COPY services/${SERVICE_NAME} ./services/${SERVICE_NAME}

WORKDIR /app/services/${SERVICE_NAME}
ENV NODE_ENV=production
# Node path helps if services require shared without knowing exact relative depth
ENV NODE_PATH=/app/shared/node_modules

CMD ["node", "src/index.js"]

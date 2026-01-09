# Use official Node.js LTS image
FROM node:20-slim

# Set working directory
WORKDIR /app

# Copy package files
COPY package.json package-lock.json ./

# Install dependencies
RUN npm ci

# Copy project files
COPY . .

# Compile during runtime (test) to avoid build-time timeouts
# RUN npx hardhat compile

# Set default command to run tests
CMD ["npx", "hardhat", "test"]

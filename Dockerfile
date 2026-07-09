FROM node:20-alpine

# Install ffmpeg for yt-dlp merging and python3 which yt-dlp requires sometimes
RUN apk add --no-cache ffmpeg python3

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy application source code
COPY . .

# Expose port
EXPOSE 4000

# Start the application
CMD ["npm", "start"]

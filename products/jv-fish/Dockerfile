FROM mcr.microsoft.com/playwright:v1.56.1-noble
WORKDIR /app
COPY package*.json ./
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm install --omit=dev
COPY server.js dashboard.html public.html client.js ./
COPY security ./security
ENV NODE_ENV=production
EXPOSE 8080
CMD ["npm","start"]

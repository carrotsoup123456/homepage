FROM node:22-alpine
WORKDIR /app
COPY package.json studio.mjs ./
COPY dist/server/index.js ./dist/server/index.js
USER node
EXPOSE 7860
CMD ["node", "studio.mjs"]

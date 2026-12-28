FROM node:22-alpine
WORKDIR /app
COPY experimental_word_llm_native_sealed.js experimental_word_llm_native_authored.js experimental_word_llm_native_casino.js experimental_word_llm_native_storage.js ./
COPY scripts/experimental/native_shared_host.js scripts/experimental/native_shared_room.js scripts/experimental/native_shared_cards.js scripts/experimental/native_shared_store.js scripts/experimental/native_sealed_presentation.js ./scripts/experimental/
COPY locales/ja.json locales/en.json locales/zh-CN.json locales/ru.json locales/es-ES.json locales/pt-BR.json locales/de.json ./locales/
ENV NODE_ENV=production
CMD ["node", "scripts/experimental/native_shared_host.js"]

FROM nginx:1.27-alpine

RUN rm -f /etc/nginx/conf.d/default.conf \
 && mkdir -p /var/cache/nginx/dar \
 && chown -R nginx:nginx /var/cache/nginx/dar

COPY conf.d/00-tuning.conf /etc/nginx/conf.d/00-tuning.conf
COPY conf.d/dar-foundation.conf /etc/nginx/conf.d/dar-foundation.conf

EXPOSE 80 443

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/nginx-health || exit 1

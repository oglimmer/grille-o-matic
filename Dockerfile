# Static site: `npm run build` runs on the host first (./oglimmer.sh build), so the image is nginx + dist.
# Unprivileged nginx: runs as a normal user on port 8080, writes only to /tmp.
FROM nginxinc/nginx-unprivileged:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY dist /usr/share/nginx/html
EXPOSE 8080

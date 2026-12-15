# Infraestructura de la pizarra

Copia de lo instalado en el servidor (Azure, `191.239.245.105`, el mismo del ERP de Walden) para poder reproducirlo.
Si se cambia algo en el servidor, actualizar acá. Hasta el 15/12/2026 vivía en `infra/` del repo de Walden
(ezetarsi/walden-erp), junto con la pizarra entera.

| Archivo | En el servidor |
|---|---|
| `systemd/pizarra.service` | pizarra en 127.0.0.1:8787 (usuario `pizarra`, `/opt/pizarra`) |
| `systemd/pizarra-tunel.service` | túnel temporal de Cloudflare (apagar cuando todos usen el dominio) |
| `systemd/pizarra-respaldo.{service,timer}` + `scripts/pizarra-respaldo.sh` | respaldo diario de la pizarra (`/opt/pizarra/respaldo.sh`) |

## nginx: un solo archivo con el ERP

El bloque de nginx de `pizarra.waldentoys.com.ar` **no está en este repo**: vive en `infra/nginx/walden.conf` de
ezetarsi/walden-erp. En el servidor es un solo archivo para la pizarra y el ERP (`/etc/nginx/sites-available/walden`), y
el bloque del puerto 80 es el mismo para los dos dominios. Por eso hay una sola copia, y ningún deploy pisa al otro:
ni `scripts/deploy-azure.sh` ni los deploys del ERP tocan nginx.

Si hay que cambiar el bloque de la pizarra, se cambia en walden-erp, se instala ese archivo entero (con los dos
bloques), `nginx -t` y recién ahí `systemctl reload nginx`.

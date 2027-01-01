# Metas

App personal para organizar objetivos diarios, semanales, mensuales y anuales.
Todo se guarda en el propio iPhone: funciona sin conexión y no depende de
ningún ordenador encendido.

## Instalar en el iPhone

1. Abre la dirección publicada de Metas en **Safari** (no en Chrome ni otro navegador).
2. Pulsa **Compartir** (el icono del cuadrado con la flecha) → **Añadir a pantalla de inicio** → **Añadir**.
3. Abre Metas desde el nuevo icono. A partir de ese momento funciona en modo avión, sin internet.

## Primer uso

Al abrir la app por primera vez, pulsa **Empezar**. Se cargan unos objetivos
iniciales (se pueden editar o archivar después desde **Objetivos**).

## Usar la app

- **Inicio.** Objetivos de hoy, con un toque para marcarlos. Los que tienen
  varios sub-pasos (como el registro de salud nocturno) se abren en una
  ventana con un botón por paso. Los que acumulan cantidad (pasos,
  hidratación) abren una ventana para sumar con botones rápidos o un número
  exacto. Debajo se ven los objetivos de la semana y un resumen de los más
  largos.
- **Objetivos.** Crear, editar o archivar cualquier objetivo: nombre, ícono,
  categoría, frecuencia (diaria/semanal/mensual/anual) y tipo de
  cumplimiento (confirmación simple, varios sub-pasos, cantidad, cantidad
  progresiva o texto obligatorio). Archivar un objetivo no borra lo ya
  registrado.
- **Calendario.** Selecciona cualquier día para ver el estado de los
  objetivos diarios de esa fecha y corregir o eliminar un registro.
- **Estadísticas.** Cumplimiento de hoy, racha general, cumplimiento por
  categoría en los últimos 30 días y racha/constancia por objetivo.

## Copia de seguridad

Desde **⚙ Ajustes**:

- **Copia de seguridad automática**: genera un código y una clave; el estado
  completo se cifra en el propio teléfono (AES-GCM, clave derivada con
  PBKDF2) y se sube a un Worker propio de Cloudflare cada vez que cambia
  algo. El servidor nunca ve los datos en claro, solo bytes cifrados.
  Guardá la clave secreta en un lugar seguro (Notas, llavero): sin ella no
  se puede restaurar.
- **Restaurar en otro iPhone**: con el código y la clave, trae la copia
  guardada y reemplaza lo que haya en este teléfono.
- **Copia manual**: exporta o restaura un archivo `.json`, para guardar en
  Archivos/iCloud/correo sin depender de internet.

## Desplegar el Worker de respaldo (una sola vez)

```powershell
cd relay
npx wrangler login
npx wrangler kv namespace create BACKUPS
```

Copiá el `id` que te devuelve en `relay/wrangler.toml` (reemplazando
`REEMPLAZAR_DESPUES_DE_CREAR_EL_KV_NAMESPACE`) y después:

```powershell
npx wrangler deploy
```

Si el dominio que te asigna Cloudflare no es
`metas-backup.cortese-federico-a2013.workers.dev`, actualizá la constante
`BACKUP_URL` en [`backup.mjs`](backup.mjs).

## Probar en el ordenador (solo para desarrollo)

Ejecutá `node dev-server.mjs` (requiere Node.js) y abrí http://localhost:4318.
Este servidor es solo para previsualizar cambios; la app instalada en el
iPhone no lo necesita para nada.

## Qué todavía no hace (y por qué)

Por ser una PWA instalada desde Safari, y no una app nativa de la App Store,
esta versión no puede leer la app Salud de iPhone (HealthKit), ni bloquear
otras apps, ni usar inteligencia artificial sin un backend intermedio que
guarde la clave del proveedor. Los pasos se cargan a mano por ahora.

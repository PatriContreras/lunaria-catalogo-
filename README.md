# Lunaria — catálogo online (primera versión funcional)

## Qué incluye

- Catálogo público responsive.
- Navegación por colecciones.
- Búsqueda, filtros por disponibilidad y ordenación.
- Ficha individual con galería de imágenes.
- Panel de administración de demostración para productos, colecciones y datos de marca.
- Subida de fotografías desde el navegador.
- Persistencia local en el navegador mediante `localStorage`.
- Identidad oficial: logotipo e icono adjuntos, colores #EFACA4 / #DFD1B3 / #000000 y fuentes Ribeye + Quicksand.
- Primer esquema SQL de Supabase en `supabase/schema.sql`.
- Consideraciones de accesibilidad: HTML semántico, foco visible, teclado, etiquetas, textos alternativos, movimiento reducido y diálogos etiquetados.

## Ejecutar en local

Requisitos: Python 3.

Desde la carpeta del proyecto ejecuta:

```bash
python3 -m http.server 8000
```

Abre `http://localhost:8000` en el navegador. También puedes utilizar cualquier servidor estático o alojamiento compatible con HTML, CSS y JavaScript.

## Importante: estado de esta primera versión

Esta entrega es un **prototipo funcional de frontend**. El panel de administración está en modo demostración y los datos e imágenes se guardan en el almacenamiento local del navegador. Eso significa que:

- Los cambios solo estarán disponibles en el navegador y dispositivo donde se hicieron.
- No existe todavía autenticación real.
- No se debe publicar esta versión tal cual como panel de administración de producción.
- No hay sincronización entre dispositivos ni una base de datos remota conectada.

Antes de publicar para uso real, hay que conectar Supabase (o un backend equivalente), activar Auth, configurar las políticas de acceso, almacenar imágenes en Storage y sustituir el modo local por operaciones remotas. El esquema inicial está en `supabase/schema.sql`; sus políticas deben revisarse y probarse con la cuenta administradora antes de producción.

## Contenido de demostración

No se han inventado pendientes ni se han utilizado fotografías de stock. El catálogo comienza sin productos reales. Las colecciones iniciales son editables y sirven para probar la navegación.

## Accesibilidad

Se han aplicado medidas iniciales orientadas a WCAG 2.2 AA. La conformidad AA no debe darse por certificada hasta realizar pruebas manuales con teclado y lectores de pantalla, auditoría de contraste sobre todos los estados, revisión responsive/zoom y pruebas con herramientas de accesibilidad.

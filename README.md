# Ruta Ica — Grupo 03

Aplicación de consola original en Java 17, con una interfaz HTML, CSS y JavaScript adicional.
Los módulos siguen siendo Inventario, Clientes, Reservas y Ventas. No se añadió SQL, frameworks ni dependencias Java externas. Las cinco clases de datos y AppMain permanecen intactas. En los Manager solo se hizo pública la visibilidad de las operaciones necesarias para el adaptador y se añadieron getters que devuelven copias de las listas. Los métodos CRUD originales siguen procesando los datos con Scanner, ArrayList, bucles y condicionales.

## Ejecutar en local

Java 17 o superior. En Linux/macOS: `sh build.sh` y `java -jar build/ToursIca-Web.jar`. En Windows: ejecutar `build.bat` y después `java -jar build\ToursIca-Web.jar`. Abrir http://localhost:8080. También puede abrirse el proyecto Maven con NetBeans y ejecutar `WebMain.java` para la interfaz o `AppMain.java` para la consola.

## Organización

- `src/main/java/com/toursica/`: clases y Manager del proyecto.
- `src/main/java/com/toursica/web/WebMain.java`: adaptador HTTP de Java, sin frameworks; recibe formularios y llama a los mismos métodos originales. Responde con los registros de los ArrayList.
- `src/main/resources/web`: HTML, CSS y JS. Los botones y el cargador adaptados de Uiverse tienen su licencia en UIVERSE-LICENSE.txt.
- `Dockerfile`, `render.yaml`: configuración para Render. El servidor escucha en 0.0.0.0 y utiliza PORT.

## Publicación en Render

Subir el contenido de esta carpeta a un nuevo repositorio GitHub; en Render crear un Web Service a partir de dicho repositorio con runtime Docker y plan gratuito, o importar render.yaml mediante Blueprint. La ruta de salud es /health. No se requiere base de datos. El plan gratuito puede detenerse por inactividad.

## Alcance académico

Datos temporales en memoria, separados por sesión de navegador. No usar datos personales reales. Reinicios, despliegues o expiración de sesión eliminan los registros. No hay autenticación de producción. Se limita a 100 sesiones, con descarte de la primera al superar ese límite; servidor de un solo hilo para evitar modificaciones simultáneas en los ArrayList y en la captura de mensajes de consola. No se debe presentar como un sistema de producción.

## Prueba local

Se comprobó mediante HTTP: registro de tour, paquete y cliente con nombres completos, rechazo de cupos insuficientes, descuento y recuperación de cupos, cambio de reserva entre servicios, registro de ventas, bloqueo de venta duplicada, eliminación de venta, cancelación de reserva y separación de sesiones. El ejemplo de 3 personas a S/80 devuelve S/240.

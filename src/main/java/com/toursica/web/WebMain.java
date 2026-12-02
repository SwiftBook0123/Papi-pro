package com.toursica.web;

import com.sun.net.httpserver.HttpServer;
import com.sun.net.httpserver.HttpExchange;
import com.toursica.clientes.*;
import com.toursica.inventario.*;
import com.toursica.reservas.*;
import com.toursica.ventas.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

// Adaptador HTTP: las reglas de negocio siguen en los Manager originales.
public class WebMain {
    private static final Map<String, WebMain> sesiones = new LinkedHashMap<>();
    private final ClienteManager clientes = new ClienteManager();
    private final InventarioManager inventario = new InventarioManager();
    private final ReservaManager reservas = new ReservaManager(clientes, inventario);
    private final VentaManager ventas = new VentaManager(reservas);
    private final Map<String, Integer> consecutivos = new HashMap<>();

    public static void main(String[] args) throws IOException {
        int puerto = Integer.parseInt(System.getenv().getOrDefault("PORT", "8080"));
        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", puerto), 0);
        // Un único hilo: los ArrayList y la salida de consola no se comparten entre peticiones simultáneas.
        server.setExecutor(java.util.concurrent.Executors.newSingleThreadExecutor());
        server.createContext("/", WebMain::atender);
        server.start();
        System.out.println("Tours Ica: http://localhost:" + puerto);
    }

    private static void atender(HttpExchange x) throws IOException {
        String path = x.getRequestURI().getPath();
        try {
            if (path.equals("/health")) { enviar(x, 200, "text/plain", "OK"); return; }
            if (path.equals("/") || path.equals("/app.js") || path.equals("/style.css")) {
                String archivo = path.equals("/") ? "/index.html" : path;
                try (InputStream in = WebMain.class.getResourceAsStream("/web" + archivo)) {
                    if (in == null) { enviar(x, 404, "text/plain", "No encontrado"); return; }
                    enviar(x, 200, path.equals("/") ? "text/html" : path.endsWith(".js") ? "text/javascript" : "text/css", new String(in.readAllBytes(), StandardCharsets.UTF_8));
                }
                return;
            }
            if (!path.equals("/api/state") && !path.equals("/api/action")) { enviar(x,404,"text/plain","No encontrado"); return; }
            WebMain app = sesion(x);
            if (path.equals("/api/state") && x.getRequestMethod().equals("GET")) {
                enviar(x, 200, "application/json", app.estado()); return;
            }
            if (path.equals("/api/action") && x.getRequestMethod().equals("POST")) {
                if (!"ToursIca".equals(x.getRequestHeaders().getFirst("X-Tours-App"))) { enviar(x,403,"text/plain","Solicitud no permitida"); return; }
                byte[] body = x.getRequestBody().readNBytes(12001);
                if (body.length > 12000) { enviar(x,413,"text/plain","Solicitud demasiado grande"); return; }
                Map<String,String> datos = new HashMap<>();
                for (String par : new String(body, StandardCharsets.UTF_8).split("&")) {
                    String[] kv = par.split("=",2);
                    datos.put(URLDecoder.decode(kv[0], StandardCharsets.UTF_8), URLDecoder.decode(kv.length>1?kv[1]:"", StandardCharsets.UTF_8));
                }
                String mensaje = app.operar(datos);
                enviar(x, 200, "application/json", "{\"mensaje\":"+json(mensaje)+",\"datos\":"+app.estado()+"}"); return;
            }
            enviar(x, 405, "text/plain", "Método no permitido");
        } catch (Exception e) { enviar(x, 400, "application/json", "{\"mensaje\":"+json("Datos inválidos: "+(e instanceof IllegalArgumentException?e.getMessage():"revise los campos"))+"}"); }
    }

    private static WebMain sesion(HttpExchange x) {
        String cookie = x.getRequestHeaders().getFirst("Cookie");
        if (cookie != null) for (String c : cookie.split(";")) {
            String s = c.trim();
            if (s.startsWith("tours=")) { WebMain app = sesiones.get(s.substring(6)); if (app != null) return app; }
        }
        if (sesiones.size() >= 100) sesiones.remove(sesiones.keySet().iterator().next());
        String id = UUID.randomUUID().toString();
        WebMain app = new WebMain();
        app.cargarDatosEjemplo();
        sesiones.put(id, app);
        x.getResponseHeaders().add("Set-Cookie", "tours="+id+"; Path=/; HttpOnly; SameSite=Strict" + ("https".equals(x.getRequestHeaders().getFirst("X-Forwarded-Proto"))?"; Secure":""));
        return app;
    }

    // Catálogo y registros ficticios iniciales para cada sesión de demostración.
    private void cargarDatosEjemplo() {
        java.time.LocalDate hoy = java.time.LocalDate.now(java.time.ZoneId.of("America/Lima"));
        ejemplo("tours", "nombre", "Atardecer en Huacachina", "destino", "Oasis de Huacachina, Ica", "precio", "95", "fecha", hoy.plusDays(3).toString(), "cupos", "18");
        ejemplo("tours", "nombre", "Ruta del Pisco y las Bodegas", "destino", "Valle de Ica", "precio", "85", "fecha", hoy.plusDays(4).toString(), "cupos", "16");
        ejemplo("tours", "nombre", "Islas Ballestas", "destino", "Paracas, Pisco", "precio", "110", "fecha", hoy.plusDays(5).toString(), "cupos", "20");
        ejemplo("tours", "nombre", "Reserva Nacional de Paracas", "destino", "Paracas, Pisco", "precio", "120", "fecha", hoy.plusDays(6).toString(), "cupos", "14");
        ejemplo("tours", "nombre", "Sobrevuelo de las Líneas de Nazca", "destino", "Nazca, Ica", "precio", "420", "fecha", hoy.plusDays(8).toString(), "cupos", "10");
        ejemplo("tours", "nombre", "Cañón de los Perdidos", "destino", "Ocucaje, Ica", "precio", "160", "fecha", hoy.plusDays(10).toString(), "cupos", "12");
        ejemplo("paquetes", "nombre", "Ica Esencial · Full Day", "descripcion", "Bodegas tradicionales, oasis y circuito de dunas.", "precio", "220", "fecha", hoy.plusDays(7).toString(), "servicios", "Transporte, guía y recorrido turístico", "cupos", "20");
        ejemplo("paquetes", "nombre", "Paracas y Huacachina · Full Day", "descripcion", "Circuito costero y aventura en el desierto.", "precio", "290", "fecha", hoy.plusDays(9).toString(), "servicios", "Transporte, paseo marítimo y guía", "cupos", "18");
        ejemplo("paquetes", "nombre", "Escapada al Sur · 2 días", "descripcion", "Experiencia cultural en Ica y Paracas.", "precio", "540", "fecha", hoy.plusDays(12).toString(), "servicios", "Alojamiento, transporte, desayuno y guía", "cupos", "12");
        ejemplo("paquetes", "nombre", "Nazca Cultural · Full Day", "descripcion", "Visita a los principales atractivos arqueológicos de Nazca.", "precio", "360", "fecha", hoy.plusDays(14).toString(), "servicios", "Transporte, guía y entradas programadas", "cupos", "14");
        ejemplo("clientes", "nombre", "Valeria Fernanda Rivas Montes", "documento", "DEMO-0001", "nacionalidad", "Peruana", "telefono", "000000001", "correo", "valeria.rivas@example.com");
        ejemplo("clientes", "nombre", "Sebastián Andrés Salazar Paredes", "documento", "DEMO-0002", "nacionalidad", "Peruana", "telefono", "000000002", "correo", "sebastian.salazar@example.com");
        ejemplo("clientes", "nombre", "Camila Alejandra Torres Mendoza", "documento", "DEMO-0003", "nacionalidad", "Peruana", "telefono", "000000003", "correo", "camila.torres@example.com");
        ejemplo("clientes", "nombre", "Diego Alonso Vargas León", "documento", "DEMO-0004", "nacionalidad", "Peruana", "telefono", "000000004", "correo", "diego.vargas@example.com");
        ejemplo("clientes", "nombre", "Lucía Isabel Herrera Vidal", "documento", "DEMO-0005", "nacionalidad", "Española", "telefono", "000000005", "correo", "lucia.herrera@example.com");
        ejemplo("clientes", "nombre", "Mateo Nicolás Silva Rojas", "documento", "DEMO-0006", "nacionalidad", "Chilena", "telefono", "000000006", "correo", "mateo.silva@example.com");
        ejemplo("clientes", "nombre", "Sofía Carolina Méndez Arias", "documento", "DEMO-0007", "nacionalidad", "Colombiana", "telefono", "000000007", "correo", "sofia.mendez@example.com");
        ejemplo("clientes", "nombre", "Martín Alejandro Acosta Ruiz", "documento", "DEMO-0008", "nacionalidad", "Argentina", "telefono", "000000008", "correo", "martin.acosta@example.com");
        ejemplo("clientes", "nombre", "Andrea Paola Castro Navarro", "documento", "DEMO-0009", "nacionalidad", "Peruana", "telefono", "000000009", "correo", "andrea.castro@example.com");
        ejemplo("clientes", "nombre", "Gabriel Esteban Núñez Soto", "documento", "DEMO-0010", "nacionalidad", "Peruana", "telefono", "000000010", "correo", "gabriel.nunez@example.com");
        ejemplo("clientes", "nombre", "Elena María Duarte Campos", "documento", "DEMO-0011", "nacionalidad", "Mexicana", "telefono", "000000011", "correo", "elena.duarte@example.com");
        ejemplo("clientes", "nombre", "Daniel Ricardo Flores Vega", "documento", "DEMO-0012", "nacionalidad", "Peruana", "telefono", "000000012", "correo", "daniel.flores@example.com");
        ejemplo("reservas", "cliente", "C001", "tipo", "Tour", "servicio", "T001", "cantidad", "4");
        ejemplo("reservas", "cliente", "C002", "tipo", "Paquete", "servicio", "P001", "cantidad", "3");
        ejemplo("reservas", "cliente", "C003", "tipo", "Tour", "servicio", "T003", "cantidad", "2");
        ejemplo("reservas", "cliente", "C004", "tipo", "Tour", "servicio", "T002", "cantidad", "5");
        ejemplo("reservas", "cliente", "C005", "tipo", "Paquete", "servicio", "P002", "cantidad", "2");
        ejemplo("reservas", "cliente", "C006", "tipo", "Tour", "servicio", "T004", "cantidad", "3");
        ejemplo("reservas", "cliente", "C007", "tipo", "Tour", "servicio", "T005", "cantidad", "2");
        ejemplo("reservas", "cliente", "C008", "tipo", "Paquete", "servicio", "P003", "cantidad", "2");
        ejemplo("reservas", "cliente", "C009", "tipo", "Tour", "servicio", "T006", "cantidad", "4");
        ejemplo("reservas", "cliente", "C010", "tipo", "Paquete", "servicio", "P004", "cantidad", "3");
        ejemplo("ventas", "reserva", "R001", "fecha", hoy.toString());
        ejemplo("ventas", "reserva", "R002", "fecha", hoy.toString());
        ejemplo("ventas", "reserva", "R003", "fecha", hoy.toString());
        ejemplo("ventas", "reserva", "R005", "fecha", hoy.toString());
        ejemplo("ventas", "reserva", "R006", "fecha", hoy.toString());
        ejemplo("ventas", "reserva", "R007", "fecha", hoy.toString());
        ejemplo("ventas", "reserva", "R008", "fecha", hoy.toString());
    }

    private void ejemplo(String modulo, String... campos) {
        Map<String,String> datos = new HashMap<>();
        datos.put("modulo", modulo);
        datos.put("accion", "crear");
        for (int i = 0; i < campos.length; i += 2) {
            datos.put(campos[i], campos[i + 1]);
        }
        int anterior = cantidadRegistros(modulo);
        String resultado = operar(datos);
        if (cantidadRegistros(modulo) != anterior + 1) {
            throw new IllegalStateException("Datos de ejemplo: " + resultado);
        }
    }

    private static void enviar(HttpExchange x, int status, String tipo, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        x.getResponseHeaders().set("Content-Type", tipo+"; charset=utf-8");
        x.getResponseHeaders().set("Cache-Control", "no-store");
        x.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
        x.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = x.getResponseBody()) { out.write(bytes); }
    }

    // Convierte un formulario HTML en los mismos datos que se ingresaban por Scanner.
    private String operar(Map<String,String> d) {
        String modulo = d.get("modulo"), accion = d.get("accion");
        if (!Set.of("tours","paquetes","clientes","reservas","ventas").contains(modulo) || !Set.of("crear","editar","eliminar").contains(accion)) throw new IllegalArgumentException("Operación desconocida");
        // El código se asigna en Java, solo al crear un registro.
        boolean crear = accion.equals("crear");
        int numero = consecutivos.getOrDefault(modulo, 1);
        int cantidadAnterior = cantidadRegistros(modulo);
        if (crear) {
            String prefijo = switch (modulo) {
                case "tours" -> "T";
                case "paquetes" -> "P";
                case "clientes" -> "C";
                case "reservas" -> "R";
                default -> "V";
            };
            d.put("codigo", prefijo + String.format(Locale.ROOT, "%03d", numero));
        }
        String[] campos;
        if (accion.equals("eliminar")) campos = new String[]{"codigo"};
        else campos = switch(modulo) {
            case "tours" -> new String[]{"codigo","nombre","destino","precio","fecha","cupos"};
            case "paquetes" -> new String[]{"codigo","nombre","descripcion","precio","fecha","servicios","cupos"};
            case "clientes" -> new String[]{"codigo","nombre","documento","nacionalidad","telefono","correo"};
            case "reservas" -> new String[]{"codigo","cliente","tipo","servicio","cantidad"};
            default -> new String[]{"codigo","reserva","fecha"};
        };
        StringBuilder entrada = new StringBuilder();
        for (String campo : campos) {
            String valor = d.getOrDefault(campo, "").trim();
            if (valor.isEmpty() || valor.length()>180 || valor.chars().anyMatch(Character::isISOControl)) throw new IllegalArgumentException("Campo inválido: "+campo);
            if (campo.equals("precio")) { double n=Double.parseDouble(valor); if (!Double.isFinite(n)||n<1||n>1000000) throw new IllegalArgumentException("Precio inválido"); }
            if (campo.equals("cupos")||campo.equals("cantidad")) { int n=Integer.parseInt(valor); if(n<0||n>10000||(campo.equals("cantidad")&&n==0)) throw new IllegalArgumentException("Cantidad inválida"); }
            if (campo.equals("fecha")) java.time.LocalDate.parse(valor);
            entrada.append(valor).append('\n');
        }
        // Scanner con delimitador de línea para aceptar nombres completos.
        // Los métodos que registran, editan y eliminan son los mismos que usa AppMain.
        PrintStream original = System.out;
        ByteArrayOutputStream captura = new ByteArrayOutputStream();
        try (Scanner scanner = new Scanner(entrada.toString()).useDelimiter("\\r?\\n").useLocale(Locale.US);
             PrintStream salida = new PrintStream(captura, true, StandardCharsets.UTF_8)) {
            System.setOut(salida);
            switch (modulo) {
                case "tours" -> { if (accion.equals("crear")) inventario.registrarTour(scanner); else if (accion.equals("editar")) inventario.editarTour(scanner,reservas); else inventario.eliminarTour(scanner,reservas); }
                case "paquetes" -> { if (accion.equals("crear")) inventario.registrarPaquete(scanner); else if (accion.equals("editar")) inventario.editarPaquete(scanner,reservas); else inventario.eliminarPaquete(scanner,reservas); }
                case "clientes" -> { if (accion.equals("crear")) clientes.registrarCliente(scanner); else if (accion.equals("editar")) clientes.editarCliente(scanner); else clientes.eliminarCliente(scanner,reservas); }
                case "reservas" -> { if (accion.equals("crear")) reservas.registrarReserva(scanner); else if (accion.equals("editar")) reservas.editarReserva(scanner,ventas); else reservas.eliminarReserva(scanner,ventas); }
                case "ventas" -> { if (accion.equals("crear")) ventas.registrarVenta(scanner); else if (accion.equals("editar")) ventas.editarVenta(scanner); else ventas.eliminarVenta(scanner); }
            }
        } finally { System.setOut(original); }
        String mensaje = captura.toString(StandardCharsets.UTF_8).trim();
        if (crear && cantidadRegistros(modulo) > cantidadAnterior) {
            consecutivos.put(modulo, numero + 1);
            mensaje += "\nCódigo asignado: " + d.get("codigo");
        }
        return mensaje;
    }

    private int cantidadRegistros(String modulo) {
        return switch (modulo) {
            case "tours" -> inventario.getTours().size();
            case "paquetes" -> inventario.getPaquetes().size();
            case "clientes" -> clientes.getClientes().size();
            case "reservas" -> reservas.getReservas().size();
            default -> ventas.getVentas().size();
        };
    }

    private static String json(Object o) {
        if(o instanceof Number) return o.toString();
        String s = String.valueOf(o).replace("\\","\\\\").replace("\"","\\\"").replace("\r","\\r").replace("\n","\\n").replace("\t","\\t");
        return "\""+s+"\"";
    }
    private static String fila(Object... v) { StringJoiner j = new StringJoiner(",","[","]"); for(Object o:v) j.add(json(o)); return j.toString(); }
    private String estado() {
        StringJoiner t=new StringJoiner(",","[","]"), p=new StringJoiner(",","[","]"), c=new StringJoiner(",","[","]"), r=new StringJoiner(",","[","]"), v=new StringJoiner(",","[","]");
        double total=0; int cupos=0;
        for(Tour a:inventario.getTours()) { t.add(fila(a.getCodigo(),a.getNombre(),a.getDestino(),a.getPrecio(),a.getFecha(),a.getCupos())); cupos+=a.getCupos(); }
        for(Paquete a:inventario.getPaquetes()) { p.add(fila(a.getCodigo(),a.getNombre(),a.getDescripcion(),a.getPrecio(),a.getFecha(),a.getServiciosIncluidos(),a.getCupos())); cupos+=a.getCupos(); }
        for(Cliente a:clientes.getClientes()) c.add(fila(a.getCodigo(),a.getNombre(),a.getDocumento(),a.getNacionalidad(),a.getTelefono(),a.getCorreo()));
        for(Reserva a:reservas.getReservas()) r.add(fila(a.getCodigo(),a.getCodigoCliente(),a.getTipoReserva(),a.getCodigoServicio(),a.getCantidadPersonas(),a.getFecha(),a.getMonto()));
        for(Venta a:ventas.getVentas()) { v.add(fila(a.getCodigo(),a.getCodigoReserva(),a.getFecha(),a.getMonto())); total+=a.getMonto(); }
        return "{\"tours\":"+t+",\"paquetes\":"+p+",\"clientes\":"+c+",\"reservas\":"+r+",\"ventas\":"+v+",\"total\":"+total+",\"cupos\":"+cupos+"}";
    }
}

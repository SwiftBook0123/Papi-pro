package com.toursica.reservas;

import java.util.ArrayList;
import java.util.Scanner;
import com.toursica.ventas.VentaManager;
import com.toursica.clientes.ClienteManager;
import com.toursica.inventario.InventarioManager;
import com.toursica.inventario.Tour;
import com.toursica.inventario.Paquete;

public class ReservaManager {
    private ArrayList<Reserva> reservas = new ArrayList<>();
    private ClienteManager clientes;
    private InventarioManager inventario;

    public ReservaManager(ClienteManager clientes, InventarioManager inventario) {
        this.clientes = clientes;
        this.inventario = inventario;
    }

    public void menuReservas(Scanner scanner, VentaManager ventas) {
        int opcion;
        do {
            System.out.println("----- Gestion de Reservas -----");
            System.out.println("1. Registrar reserva");
            System.out.println("2. Listar reservas");
            System.out.println("3. Buscar reserva");
            System.out.println("4. Editar reserva");
            System.out.println("5. Eliminar reserva");
            System.out.println("6. Volver al menu principal");
            System.out.print("Opcion: ");
            try { opcion = scanner.nextInt(); } catch (Exception e) { scanner.nextLine(); opcion = -1; }
            try {
                switch (opcion) {
                    case 1 -> registrarReserva(scanner);
                    case 2 -> listarReservas();
                    case 3 -> buscarReserva(scanner);
                    case 4 -> editarReserva(scanner, ventas);
                    case 5 -> eliminarReserva(scanner, ventas);
                    case 6 -> System.out.println("Regresando...");
                    default -> System.out.println("Opcion no valida.");
                }
            } catch (java.util.InputMismatchException e) {
                System.out.println("Dato invalido.");
                scanner.nextLine();
            }
        } while (opcion != 6);
    }

    private boolean existeReserva(String codigo) {
        for (Reserva r : reservas) if (r.getCodigo().equals(codigo)) return true;
        return false;
    }

    public void registrarReserva(Scanner scanner) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        if (existeReserva(codigo)) {
            System.out.println("Codigo ya existe."); return;
        }
        Reserva nueva = leerReserva(scanner, codigo, null);
        if (nueva != null) {
            cambiarCupos(nueva, -nueva.getCantidadPersonas());
            reservas.add(nueva);
            System.out.println("Reserva registrada. Monto: S/. " + nueva.getMonto());
        }
    }

    private void listarReservas() {
        if (reservas.isEmpty()) System.out.println("No hay reservas.");
        else {
            for (Reserva r : reservas) {
                r.mostrarInfo();
            }
        }
    }

    private void buscarReserva(Scanner scanner) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        for (Reserva r : reservas)
            if (r.getCodigo().equals(codigo)) { r.mostrarInfo(); return; }
        System.out.println("Reserva no encontrada.");
    }

    public void editarReserva(Scanner scanner, VentaManager ventas) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        Reserva anterior = obtenerReserva(codigo);
        if (anterior == null) {
            System.out.println("Reserva no encontrada."); return;
        }
        if (ventas.tieneVenta(codigo)) {
            System.out.println("La reserva ya tiene una venta."); return;
        }
        Reserva nueva = leerReserva(scanner, codigo, anterior);
        if (nueva != null) {
            cambiarCupos(anterior, anterior.getCantidadPersonas());
            cambiarCupos(nueva, -nueva.getCantidadPersonas());
            anterior.setCodigoCliente(nueva.getCodigoCliente());
            anterior.setTipoReserva(nueva.getTipoReserva());
            anterior.setCodigoServicio(nueva.getCodigoServicio());
            anterior.setCantidadPersonas(nueva.getCantidadPersonas());
            anterior.setFecha(nueva.getFecha());
            anterior.setMonto(nueva.getMonto());
            System.out.println("Reserva editada. Monto: S/. " + anterior.getMonto());
        }
    }

    public void eliminarReserva(Scanner scanner, VentaManager ventas) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        Reserva r = obtenerReserva(codigo);
        if (r == null) {
            System.out.println("Reserva no encontrada."); return;
        }
        if (ventas.tieneVenta(codigo)) {
            System.out.println("Primero elimine la venta asociada."); return;
        }
        cambiarCupos(r, r.getCantidadPersonas());
        reservas.remove(r);
        System.out.println("Reserva eliminada. Cupos recuperados.");
    }

    public Reserva obtenerReserva(String codigo) {
        for (Reserva r : reservas) {
            if (r.getCodigo().equals(codigo)) return r;
        }
        return null;
    }

    public boolean tieneCliente(String codigo) {
        for (Reserva r : reservas) {
            if (r.getCodigoCliente().equals(codigo)) return true;
        }
        return false;
    }

    public boolean tieneServicio(String tipo, String codigo) {
        for (Reserva r : reservas) {
            if (r.getTipoReserva().equalsIgnoreCase(tipo) && r.getCodigoServicio().equals(codigo)) return true;
        }
        return false;
    }

    // Lee los datos y comprueba los cupos antes de guardar o editar.
    private Reserva leerReserva(Scanner scanner, String codigo, Reserva anterior) {
        System.out.print("Codigo Cliente: ");
        String codigoCliente = scanner.next();
        if (!clientes.existeCliente(codigoCliente)) {
            System.out.println("Cliente no encontrado."); return null;
        }
        System.out.print("Tipo (Tour/Paquete): ");
        String tipo = scanner.next();
        System.out.print("Codigo del servicio: ");
        String codigoServicio = scanner.next();
        int cupos;
        double precio;
        String fecha;
        if (tipo.equalsIgnoreCase("Tour")) {
            Tour t = inventario.obtenerTour(codigoServicio);
            if (t == null) { System.out.println("Tour no encontrado."); return null; }
            cupos = t.getCupos();
            precio = t.getPrecio();
            fecha = t.getFecha();
        } else if (tipo.equalsIgnoreCase("Paquete")) {
            Paquete p = inventario.obtenerPaquete(codigoServicio);
            if (p == null) { System.out.println("Paquete no encontrado."); return null; }
            cupos = p.getCupos();
            precio = p.getPrecio();
            fecha = p.getFecha();
        } else {
            System.out.println("Tipo invalido."); return null;
        }
        if (anterior != null && anterior.getTipoReserva().equalsIgnoreCase(tipo)
                && anterior.getCodigoServicio().equals(codigoServicio)) {
            cupos = cupos + anterior.getCantidadPersonas();
        }
        System.out.print("Cantidad personas: ");
        int cantidad = scanner.nextInt();
        if (cantidad < 1 || cantidad > cupos) {
            System.out.println("Cantidad invalida o cupos insuficientes."); return null;
        }
        double monto = precio * cantidad;
        return new Reserva(codigo, codigoCliente, tipo, codigoServicio, cantidad, fecha, monto);
    }

    // Al reservar se resta; al cancelar se suma.
    private void cambiarCupos(Reserva r, int cantidad) {
        if (r.getTipoReserva().equalsIgnoreCase("Tour")) {
            Tour t = inventario.obtenerTour(r.getCodigoServicio());
            t.setCupos(t.getCupos() + cantidad);
        } else {
            Paquete p = inventario.obtenerPaquete(r.getCodigoServicio());
            p.setCupos(p.getCupos() + cantidad);
        }
    }


    // Copias de las listas para mostrar los registros en la interfaz web.
    public ArrayList<Reserva> getReservas() {
        return new ArrayList<>(reservas);
    }
}

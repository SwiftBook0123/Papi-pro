package com.toursica.ventas;

import java.util.ArrayList;
import java.util.Scanner;
import com.toursica.reservas.Reserva;
import com.toursica.reservas.ReservaManager;

public class VentaManager {
    private ArrayList<Venta> ventas = new ArrayList<>();
    private ReservaManager reservas;

    public VentaManager(ReservaManager reservas) {
        this.reservas = reservas;
    }

    public void menuVentas(Scanner scanner) {
        int opcion;
        do {
            System.out.println("----- Gestion de Ventas -----");
            System.out.println("1. Registrar venta");
            System.out.println("2. Listar ventas");
            System.out.println("3. Buscar venta");
            System.out.println("4. Editar venta");
            System.out.println("5. Eliminar venta");
            System.out.println("6. Resumen total vendido");
            System.out.println("7. Volver al menu principal");
            System.out.print("Opcion: ");
            try { opcion = scanner.nextInt(); } catch (Exception e) { scanner.nextLine(); opcion = -1; }
            try {
                switch (opcion) {
                    case 1 -> registrarVenta(scanner);
                    case 2 -> listarVentas();
                    case 3 -> buscarVenta(scanner);
                    case 4 -> editarVenta(scanner);
                    case 5 -> eliminarVenta(scanner);
                    case 6 -> resumenDeVentas();
                    case 7 -> System.out.println("Regresando...");
                    default -> System.out.println("Opcion no valida.");
                }
            } catch (java.util.InputMismatchException e) {
                System.out.println("Dato invalido.");
                scanner.nextLine();
            }
        } while (opcion != 7);
    }

    private boolean existeVenta(String codigo) {
        for (Venta v : ventas) if (v.getCodigo().equals(codigo)) return true;
        return false;
    }

    public void registrarVenta(Scanner scanner) {
        try {
            System.out.print("Codigo: ");
            String codigo = scanner.next();
            if (existeVenta(codigo)) { System.out.println("Codigo ya existe."); return; }
            System.out.print("Codigo reserva: ");
            String codigoReserva = scanner.next();
            Reserva r = reservas.obtenerReserva(codigoReserva);
            if (r == null) { System.out.println("Reserva no encontrada."); return; }
            if (tieneVenta(codigoReserva)) { System.out.println("La reserva ya tiene una venta."); return; }
            System.out.print("Fecha: ");
            String fecha = scanner.next();
            double monto = r.getMonto();
            Venta venta = new Venta(codigo, codigoReserva, fecha, monto);
            ventas.add(venta);
            System.out.println("Venta registrada.");
            venta.mostrarInfo();
        } catch (Exception e) { System.out.println("Error entrada."); scanner.nextLine(); }
    }

    private void listarVentas() {
        if (ventas.isEmpty()) System.out.println("No hay ventas.");
        else {
            for (Venta v : ventas) {
                v.mostrarInfo();
            }
        }
    }

    private void buscarVenta(Scanner scanner) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        for (Venta v : ventas)
            if (v.getCodigo().equals(codigo)) { v.mostrarInfo(); return; }
        System.out.println("Venta no encontrada.");
    }

    public void editarVenta(Scanner scanner) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        for (Venta v : ventas)
            if (v.getCodigo().equals(codigo)) {
                System.out.print("Nuevo codigo reserva: ");
                String codigoReserva = scanner.next();
                Reserva r = reservas.obtenerReserva(codigoReserva);
                if (r == null) { System.out.println("Reserva no encontrada."); return; }
                if (!v.getCodigoReserva().equals(codigoReserva) && tieneVenta(codigoReserva)) {
                    System.out.println("La reserva ya tiene una venta."); return;
                }
                System.out.print("Nueva fecha: "); String fecha = scanner.next();
                v.setCodigoReserva(codigoReserva);
                v.setFecha(fecha);
                v.setMonto(r.getMonto());
                System.out.println("Venta editada."); return;
            }
        System.out.println("Venta no encontrada.");
    }

    public void eliminarVenta(Scanner scanner) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        boolean eliminado = false;
        for (int i = 0; i < ventas.size(); i++) {
            if (ventas.get(i).getCodigo().equals(codigo)) {
                ventas.remove(i);
                eliminado = true;
                break;
            }
        }
        System.out.println(eliminado ? "Venta eliminada." : "Venta no encontrada.");
    }

    private void resumenDeVentas() {
        double total = 0;
        for (Venta v : ventas) total += v.getMonto();
        System.out.println("Total vendido: S/. " + total);
    }

    public boolean tieneVenta(String codigoReserva) {
        for (Venta v : ventas) {
            if (v.getCodigoReserva().equals(codigoReserva)) return true;
        }
        return false;
    }


    // Copias de las listas para mostrar los registros en la interfaz web.
    public ArrayList<Venta> getVentas() {
        return new ArrayList<>(ventas);
    }
}

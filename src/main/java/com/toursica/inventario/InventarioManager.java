package com.toursica.inventario;

import java.util.ArrayList;
import java.util.Scanner;
import com.toursica.reservas.ReservaManager;

public class InventarioManager {
    private ArrayList<Tour> tours = new ArrayList<>();
    private ArrayList<Paquete> paquetes = new ArrayList<>();

    public void menuInventario(Scanner scanner, ReservaManager reservas) {
        int opcion;
        do {
            System.out.println("----- Inventario -----");
            System.out.println("1. Registrar Tour");
            System.out.println("2. Listar Tours");
            System.out.println("3. Buscar Tour");
            System.out.println("4. Editar Tour");
            System.out.println("5. Eliminar Tour");
            System.out.println("6. Registrar Paquete");
            System.out.println("7. Listar Paquetes");
            System.out.println("8. Buscar Paquete");
            System.out.println("9. Editar Paquete");
            System.out.println("10. Eliminar Paquete");
            System.out.println("11. Volver al menu principal");
            System.out.print("Opcion: ");
            try {
                opcion = scanner.nextInt();
            } catch (Exception e) {
                scanner.nextLine();
                opcion = -1;
            }
            try {
                switch (opcion) {
                    case 1 -> registrarTour(scanner);
                    case 2 -> listarTours();
                    case 3 -> buscarTour(scanner);
                    case 4 -> editarTour(scanner, reservas);
                    case 5 -> eliminarTour(scanner, reservas);
                    case 6 -> registrarPaquete(scanner);
                    case 7 -> listarPaquetes();
                    case 8 -> buscarPaquete(scanner);
                    case 9 -> editarPaquete(scanner, reservas);
                    case 10 -> eliminarPaquete(scanner, reservas);
                    case 11 -> System.out.println("Volviendo...");
                    default -> System.out.println("Opcion no valida.");
                }
            } catch (java.util.InputMismatchException e) {
                System.out.println("Dato invalido.");
                scanner.nextLine();
            }
        } while (opcion != 11);
    }

    public boolean existeTour(String codigo) {
        for (Tour t : tours) if (t.getCodigo().equals(codigo)) return true;
        return false;
    }

    public void registrarTour(Scanner scanner) {
        try {
            System.out.print("Codigo: ");
            String codigo = scanner.next();
            if (existeTour(codigo)) { System.out.println("Ya existe ese codigo."); return; }
            System.out.print("Nombre: ");
            String nombre = scanner.next();
            System.out.print("Destino: ");
            String destino = scanner.next();
            System.out.print("Precio: ");
            double precio = scanner.nextDouble();
            System.out.print("Fecha: ");
            String fecha = scanner.next();
            System.out.print("Cupos: ");
            int cupos = scanner.nextInt();
            if (!Double.isFinite(precio) || precio < 1 || cupos < 1) { System.out.println("Precio/cupos invalidos."); return; }
            tours.add(new Tour(codigo, nombre, destino, precio, fecha, cupos));
            System.out.println("Tour registrado.");
        } catch (Exception e) { System.out.println("Error en la entrada."); scanner.nextLine(); }
    }

    private void listarTours() {
        if (tours.isEmpty()) System.out.println("No hay tours.");
        else {
            for (Tour t : tours) {
                t.mostrarInfo();
            }
        }
    }

    private void buscarTour(Scanner scanner) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        for (Tour t : tours) if (t.getCodigo().equals(codigo)) { t.mostrarInfo(); return; }
        System.out.println("No se encontro el tour.");
    }

    public void editarTour(Scanner scanner, ReservaManager reservas) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        if (reservas.tieneServicio("Tour", codigo)) {
            System.out.println("El servicio tiene reservas.");
            return;
        }
        for (Tour t : tours) if (t.getCodigo().equals(codigo)) {
            System.out.print("Nuevo nombre: "); String nombre = scanner.next();
            System.out.print("Nuevo destino: "); String destino = scanner.next();
            System.out.print("Nuevo precio: "); double precio = scanner.nextDouble();
            System.out.print("Nueva fecha: "); String fecha = scanner.next();
            System.out.print("Nuevos cupos: "); int cupos = scanner.nextInt();
            if (!Double.isFinite(precio) || precio < 1 || cupos < 0) {
                System.out.println("Precio/cupos invalidos."); return;
            }
            t.setNombre(nombre); t.setDestino(destino); t.setPrecio(precio);
            t.setFecha(fecha); t.setCupos(cupos);
            System.out.println("Tour editado."); return;
        }
        System.out.println("No se encontro el tour.");
    }

    public void eliminarTour(Scanner scanner, ReservaManager reservas) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        if (reservas.tieneServicio("Tour", codigo)) {
            System.out.println("El servicio tiene reservas.");
            return;
        }
        boolean eliminado = false;
        for (int i = 0; i < tours.size(); i++) {
            if (tours.get(i).getCodigo().equals(codigo)) {
                tours.remove(i);
                eliminado = true;
                break;
            }
        }
        System.out.println(eliminado ? "Tour eliminado." : "No se encontro el tour.");
    }

    public boolean existePaquete(String codigo) {
        for (Paquete p : paquetes) if (p.getCodigo().equals(codigo)) return true;
        return false;
    }

    public void registrarPaquete(Scanner scanner) {
        try {
            System.out.print("Codigo: ");
            String codigo = scanner.next();
            if (existePaquete(codigo)) { System.out.println("Ya existe ese codigo."); return; }
            System.out.print("Nombre: ");
            String nombre = scanner.next();
            System.out.print("Descripcion: ");
            scanner.nextLine();
            String descripcion = scanner.nextLine();
            System.out.print("Precio: ");
            double precio = scanner.nextDouble();
            System.out.print("Fecha: ");
            String fecha = scanner.next();
            System.out.print("Servicios incluidos: ");
            scanner.nextLine();
            String servicios = scanner.nextLine();
            System.out.print("Cupos: ");
            int cupos = scanner.nextInt();
            if (!Double.isFinite(precio) || precio < 1 || cupos < 1) { System.out.println("Precio/cupos invalidos."); return; }
            paquetes.add(new Paquete(codigo, nombre, descripcion, precio, fecha, servicios, cupos));
            System.out.println("Paquete registrado.");
        } catch (Exception e) { System.out.println("Error en la entrada."); scanner.nextLine(); }
    }

    private void listarPaquetes() {
        if (paquetes.isEmpty()) System.out.println("No hay paquetes.");
        else {
            for (Paquete p : paquetes) {
                p.mostrarInfo();
            }
        }
    }

    private void buscarPaquete(Scanner scanner) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        for (Paquete p : paquetes) if (p.getCodigo().equals(codigo)) { p.mostrarInfo(); return; }
        System.out.println("No se encontro el paquete.");
    }

    public void editarPaquete(Scanner scanner, ReservaManager reservas) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        if (reservas.tieneServicio("Paquete", codigo)) {
            System.out.println("El servicio tiene reservas.");
            return;
        }
        for (Paquete p : paquetes) if (p.getCodigo().equals(codigo)) {
            System.out.print("Nuevo nombre: "); String nombre = scanner.next();
            System.out.print("Nueva descripcion: "); scanner.nextLine(); String descripcion = scanner.nextLine();
            System.out.print("Nuevo precio: "); double precio = scanner.nextDouble();
            System.out.print("Nueva fecha: "); String fecha = scanner.next();
            System.out.print("Nuevos servicios: "); scanner.nextLine(); String servicios = scanner.nextLine();
            System.out.print("Nuevos cupos: "); int cupos = scanner.nextInt();
            if (!Double.isFinite(precio) || precio < 1 || cupos < 0) {
                System.out.println("Precio/cupos invalidos."); return;
            }
            p.setNombre(nombre); p.setDescripcion(descripcion); p.setPrecio(precio);
            p.setFecha(fecha); p.setServiciosIncluidos(servicios); p.setCupos(cupos);
            System.out.println("Paquete editado."); return;
        }
        System.out.println("No se encontro el paquete.");
    }

    public void eliminarPaquete(Scanner scanner, ReservaManager reservas) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        if (reservas.tieneServicio("Paquete", codigo)) {
            System.out.println("El servicio tiene reservas.");
            return;
        }
        boolean eliminado = false;
        for (int i = 0; i < paquetes.size(); i++) {
            if (paquetes.get(i).getCodigo().equals(codigo)) {
                paquetes.remove(i);
                eliminado = true;
                break;
            }
        }
        System.out.println(eliminado ? "Paquete eliminado." : "No se encontro el paquete.");
    }

    public Tour obtenerTour(String codigo) {
        for (Tour t : tours) {
            if (t.getCodigo().equals(codigo)) {
                return t;
            }
        }
        return null;
    }


    public Paquete obtenerPaquete(String codigo) {
        for (Paquete p : paquetes) {
            if (p.getCodigo().equals(codigo)) {
                return p;
            }
        }
        return null;
    }


    // Copias de las listas para mostrar los registros en la interfaz web.
    public ArrayList<Tour> getTours() {
        return new ArrayList<>(tours);
    }
    public ArrayList<Paquete> getPaquetes() {
        return new ArrayList<>(paquetes);
    }
}

package com.toursica.clientes;

import java.util.ArrayList;
import java.util.Scanner;
import com.toursica.reservas.ReservaManager;

public class ClienteManager {
    private ArrayList<Cliente> clientes = new ArrayList<>();

    public void menuClientes(Scanner scanner, ReservaManager reservas) {
        int opcion;
        do {
            System.out.println("----- Gestion de Clientes -----");
            System.out.println("1. Registrar cliente");
            System.out.println("2. Listar clientes");
            System.out.println("3. Buscar cliente");
            System.out.println("4. Editar cliente");
            System.out.println("5. Eliminar cliente");
            System.out.println("6. Volver al menu principal");
            System.out.print("Opcion: ");
            try {
                opcion = scanner.nextInt();
            } catch (Exception e) {
                scanner.nextLine();
                opcion = -1;
            }
            try {
                switch (opcion) {
                    case 1 -> registrarCliente(scanner);
                    case 2 -> listarClientes();
                    case 3 -> buscarCliente(scanner);
                    case 4 -> editarCliente(scanner);
                    case 5 -> eliminarCliente(scanner, reservas);
                    case 6 -> System.out.println("Regresando...");
                    default -> System.out.println("Opcion no valida.");
                }
            } catch (java.util.InputMismatchException e) {
                System.out.println("Dato invalido.");
                scanner.nextLine();
            }
        } while (opcion != 6);
    }

    public boolean existeCliente(String codigo) {
        for (Cliente c : clientes) if (c.getCodigo().equals(codigo)) return true;
        return false;
    }

    public void registrarCliente(Scanner scanner) {
        try {
            System.out.print("Codigo: ");
            String codigo = scanner.next();
            if (existeCliente(codigo)) { System.out.println("Codigo ya existe."); return; }
            System.out.print("Nombre: ");
            String nombre = scanner.next();
            System.out.print("DNI/Pasaporte: ");
            String documento = scanner.next();
            System.out.print("Nacionalidad: ");
            String nacionalidad = scanner.next();
            System.out.print("Telefono: ");
            String telefono = scanner.next();
            System.out.print("Correo: ");
            String correo = scanner.next();
            clientes.add(new Cliente(codigo, nombre, documento, nacionalidad, telefono, correo));
            System.out.println("Cliente registrado.");
        } catch (Exception e) {
            System.out.println("Error en la entrada.");
            scanner.nextLine();
        }
    }

    private void listarClientes() {
        if (clientes.isEmpty()) System.out.println("No hay clientes.");
        else {
            for (Cliente c : clientes) {
                c.mostrarInfo();
            }
        }
    }

    private void buscarCliente(Scanner scanner) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        for (Cliente c : clientes)
            if (c.getCodigo().equals(codigo)) { c.mostrarInfo(); return; }
        System.out.println("Cliente no encontrado.");
    }

    public void editarCliente(Scanner scanner) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        for (Cliente c : clientes)
            if (c.getCodigo().equals(codigo)) {
                System.out.print("Nuevo nombre: "); c.setNombre(scanner.next());
                System.out.print("Nuevo DNI/Pasaporte: "); c.setDocumento(scanner.next());
                System.out.print("Nueva nacionalidad: "); c.setNacionalidad(scanner.next());
                System.out.print("Nuevo telefono: "); c.setTelefono(scanner.next());
                System.out.print("Nuevo correo: "); c.setCorreo(scanner.next());
                System.out.println("Cliente editado.");
                return;
            }
        System.out.println("Cliente no encontrado.");
    }

    public void eliminarCliente(Scanner scanner, ReservaManager reservas) {
        System.out.print("Codigo: ");
        String codigo = scanner.next();
        if (reservas.tieneCliente(codigo)) {
            System.out.println("El cliente tiene reservas.");
            return;
        }
        boolean eliminado = false;
        for (int i = 0; i < clientes.size(); i++) {
            if (clientes.get(i).getCodigo().equals(codigo)) {
                clientes.remove(i);
                eliminado = true;
                break;
            }
        }
        System.out.println(eliminado ? "Cliente eliminado." : "Cliente no encontrado.");
    }

    // Copias de las listas para mostrar los registros en la interfaz web.
    public ArrayList<Cliente> getClientes() {
        return new ArrayList<>(clientes);
    }
}

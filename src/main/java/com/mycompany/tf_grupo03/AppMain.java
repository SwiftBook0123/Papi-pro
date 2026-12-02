package com.mycompany.tf_grupo03;

import java.util.Scanner;
import com.toursica.clientes.ClienteManager;
import com.toursica.inventario.InventarioManager;
import com.toursica.reservas.ReservaManager;
import com.toursica.ventas.VentaManager;

public class AppMain {
    public static void main(String[] args) {
        Scanner teclado = new Scanner(System.in);
        int opcion;
        InventarioManager inventario = new InventarioManager();
        ClienteManager clientes = new ClienteManager();
        ReservaManager reservas = new ReservaManager(clientes, inventario);
        VentaManager ventas = new VentaManager(reservas);

        System.out.println("Bienvenido al Sistema de Tours en Ica");
        do {
            System.out.println("===== MENU PRINCIPAL =====");
            System.out.println("1. Inventario de Tours y Paquetes");
            System.out.println("2. Gestion de Clientes");
            System.out.println("3. Reservas");
            System.out.println("4. Ventas");
            System.out.println("5. Salir");
            System.out.print("Elija una opcion: ");
            try {
                opcion = teclado.nextInt();
            } catch (Exception e) {
                teclado.nextLine();
                opcion = -1;
            }
            switch (opcion) {
                case 1 -> inventario.menuInventario(teclado, reservas);
                case 2 -> clientes.menuClientes(teclado, reservas);
                case 3 -> reservas.menuReservas(teclado, ventas);
                case 4 -> ventas.menuVentas(teclado);
                case 5 -> System.out.println("!Hasta luego!");
                default -> System.out.println("Opcion no valida.");
            }
        } while (opcion != 5);
    }
}

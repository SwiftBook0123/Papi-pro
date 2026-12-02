package com.toursica.inventario;

public class Paquete {
    private String codigo;
    private String nombre;
    private String descripcion;
    private double precio;
    private String fecha;
    private String serviciosIncluidos;
    private int cupos;

    public Paquete(String codigo, String nombre, String descripcion, double precio, String fecha, String serviciosIncluidos, int cupos) {
        this.codigo = codigo;
        this.nombre = nombre;
        this.descripcion = descripcion;
        this.precio = precio;
        this.fecha = fecha;
        this.serviciosIncluidos = serviciosIncluidos;
        this.cupos = cupos;
    }

    public String getCodigo() { return codigo; }
    public void setCodigo(String codigo) { this.codigo = codigo; }
    public String getNombre() { return nombre; }
    public void setNombre(String nombre) { this.nombre = nombre; }
    public String getDescripcion() { return descripcion; }
    public void setDescripcion(String descripcion) { this.descripcion = descripcion; }
    public double getPrecio() { return precio; }
    public void setPrecio(double precio) { this.precio = precio; }
    public String getFecha() { return fecha; }
    public void setFecha(String fecha) { this.fecha = fecha; }
    public String getServiciosIncluidos() { return serviciosIncluidos; }
    public void setServiciosIncluidos(String serviciosIncluidos) { this.serviciosIncluidos = serviciosIncluidos; }
    public int getCupos() { return cupos; }
    public void setCupos(int cupos) { this.cupos = cupos; }

    public void mostrarInfo() {
        System.out.println("Codigo: " + codigo + " | Nombre: " + nombre + " | Descripcion: " + descripcion
                + " | Precio: " + precio + " | Fecha: " + fecha
                + " | Servicios: " + serviciosIncluidos + " | Cupos: " + cupos);
    }
}

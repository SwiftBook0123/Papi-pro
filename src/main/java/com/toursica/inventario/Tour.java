package com.toursica.inventario;

public class Tour {
    private String codigo;
    private String nombre;
    private String destino;
    private double precio;
    private String fecha;
    private int cupos;

    public Tour(String codigo, String nombre, String destino, double precio, String fecha, int cupos) {
        this.codigo = codigo;
        this.nombre = nombre;
        this.destino = destino;
        this.precio = precio;
        this.fecha = fecha;
        this.cupos = cupos;
    }

    public String getCodigo() { return codigo; }
    public void setCodigo(String codigo) { this.codigo = codigo; }
    public String getNombre() { return nombre; }
    public void setNombre(String nombre) { this.nombre = nombre; }
    public String getDestino() { return destino; }
    public void setDestino(String destino) { this.destino = destino; }
    public double getPrecio() { return precio; }
    public void setPrecio(double precio) { this.precio = precio; }
    public String getFecha() { return fecha; }
    public void setFecha(String fecha) { this.fecha = fecha; }
    public int getCupos() { return cupos; }
    public void setCupos(int cupos) { this.cupos = cupos; }

    public void mostrarInfo() {
        System.out.println("Codigo: " + codigo + " | Nombre: " + nombre + " | Destino: " + destino
                + " | Precio: " + precio + " | Fecha: " + fecha + " | Cupos: " + cupos);
    }
}

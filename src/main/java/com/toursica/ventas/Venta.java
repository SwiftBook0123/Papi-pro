package com.toursica.ventas;

public class Venta {
    private String codigo;
    private String codigoReserva;
    private String fecha;
    private double monto;

    public Venta(String codigo, String codigoReserva, String fecha, double monto) {
        this.codigo = codigo;
        this.codigoReserva = codigoReserva;
        this.fecha = fecha;
        this.monto = monto;
    }

    public String getCodigo() { return codigo; }
    public void setCodigo(String codigo) { this.codigo = codigo; }
    public String getCodigoReserva() { return codigoReserva; }
    public void setCodigoReserva(String codigoReserva) { this.codigoReserva = codigoReserva; }
    public String getFecha() { return fecha; }
    public void setFecha(String fecha) { this.fecha = fecha; }
    public double getMonto() { return monto; }
    public void setMonto(double monto) { this.monto = monto; }

    public void mostrarInfo() {
        System.out.println("Codigo: " + codigo + " | Reserva: " + codigoReserva
                + " | Fecha: " + fecha + " | Monto: " + monto);
    }
}

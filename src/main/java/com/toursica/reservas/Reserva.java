package com.toursica.reservas;

public class Reserva {
    private String codigo;
    private String codigoCliente;
    private String tipoReserva; // "Tour" o "Paquete"
    private String codigoServicio;
    private int cantidadPersonas;
    private String fecha;
    private double monto;

    public Reserva(String codigo, String codigoCliente, String tipoReserva, String codigoServicio,
                   int cantidadPersonas, String fecha, double monto) {
        this.codigo = codigo;
        this.codigoCliente = codigoCliente;
        this.tipoReserva = tipoReserva;
        this.codigoServicio = codigoServicio;
        this.cantidadPersonas = cantidadPersonas;
        this.fecha = fecha;
        this.monto = monto;
    }

    public String getCodigo() { return codigo; }
    public void setCodigo(String codigo) { this.codigo = codigo; }
    public String getCodigoCliente() { return codigoCliente; }
    public void setCodigoCliente(String codigoCliente) { this.codigoCliente = codigoCliente; }
    public String getTipoReserva() { return tipoReserva; }
    public void setTipoReserva(String tipoReserva) { this.tipoReserva = tipoReserva; }
    public String getCodigoServicio() { return codigoServicio; }
    public void setCodigoServicio(String codigoServicio) { this.codigoServicio = codigoServicio; }
    public int getCantidadPersonas() { return cantidadPersonas; }
    public void setCantidadPersonas(int cantidadPersonas) { this.cantidadPersonas = cantidadPersonas; }
    public String getFecha() { return fecha; }
    public void setFecha(String fecha) { this.fecha = fecha; }
    public double getMonto() { return monto; }
    public void setMonto(double monto) { this.monto = monto; }

    public void mostrarInfo() {
        System.out.println("Codigo Reserva: " + codigo + " | Cliente: " + codigoCliente
                + " | Tipo: " + tipoReserva + " | Servicio: " + codigoServicio
                + " | Personas: " + cantidadPersonas + " | Fecha: " + fecha + " | Monto: " + monto);
    }
}

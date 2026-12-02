package com.toursica.clientes;

public class Cliente {
    private String codigo;
    private String nombre;
    private String documento;
    private String nacionalidad;
    private String telefono;
    private String correo;

    public Cliente(String codigo, String nombre, String documento, String nacionalidad, String telefono, String correo) {
        this.codigo = codigo;
        this.nombre = nombre;
        this.documento = documento;
        this.nacionalidad = nacionalidad;
        this.telefono = telefono;
        this.correo = correo;
    }

    public String getCodigo() { return codigo; }
    public void setCodigo(String codigo) { this.codigo = codigo; }
    public String getNombre() { return nombre; }
    public void setNombre(String nombre) { this.nombre = nombre; }
    public String getDocumento() { return documento; }
    public void setDocumento(String documento) { this.documento = documento; }
    public String getNacionalidad() { return nacionalidad; }
    public void setNacionalidad(String nacionalidad) { this.nacionalidad = nacionalidad; }
    public String getTelefono() { return telefono; }
    public void setTelefono(String telefono) { this.telefono = telefono; }
    public String getCorreo() { return correo; }
    public void setCorreo(String correo) { this.correo = correo; }

    public void mostrarInfo() {
        System.out.println("Codigo: " + codigo + " | Nombre: " + nombre + " | DNI: " + documento
                + " | Nacionalidad: " + nacionalidad + " | Telefono: " + telefono + " | Correo: " + correo);
    }
}

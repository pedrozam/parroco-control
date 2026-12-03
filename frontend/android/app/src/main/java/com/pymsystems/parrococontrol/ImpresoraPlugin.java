package com.pymsystems.parrococontrol;

import android.content.Context;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.util.Base64;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Imprime un PDF con el diálogo de impresión de Android (impresoras de la red, Wi-Fi Direct o «Guardar como PDF»).
 * El WebView de la app no tiene window.print(): el visor de archivos le pasa aquí el PDF que está mostrando.
 */
@CapacitorPlugin(name = "Impresora")
public class ImpresoraPlugin extends Plugin {

    @PluginMethod
    public void imprimir(PluginCall call) {
        String datos = call.getString("base64");
        String nombre = call.getString("nombre", "documento.pdf");
        if (datos == null || datos.isEmpty()) {
            call.reject("No hay documento para imprimir");
            return;
        }
        final File archivo;
        try {
            archivo = new File(getContext().getCacheDir(), "impresion.pdf");
            try (OutputStream salida = new FileOutputStream(archivo)) {
                salida.write(Base64.decode(datos, Base64.DEFAULT));
            }
        } catch (Exception e) {
            call.reject("No se pudo preparar el documento para imprimir");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager impresion = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                impresion.print(nombre, new Adaptador(archivo, nombre), new PrintAttributes.Builder().build());
                call.resolve();
            } catch (Exception e) {
                call.reject("Este teléfono no pudo abrir la impresión");
            }
        });
    }

    /** Entrega el PDF tal cual: Android lo muestra en la vista previa y lo manda a la impresora elegida. */
    private static class Adaptador extends PrintDocumentAdapter {
        private final File archivo;
        private final String nombre;

        Adaptador(File archivo, String nombre) {
            this.archivo = archivo;
            this.nombre = nombre;
        }

        @Override
        public void onLayout(PrintAttributes anteriores, PrintAttributes nuevos, CancellationSignal cancelar, LayoutResultCallback resultado, Bundle extras) {
            if (cancelar.isCanceled()) {
                resultado.onLayoutCancelled();
                return;
            }
            PrintDocumentInfo info = new PrintDocumentInfo.Builder(nombre)
                .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                .build();
            resultado.onLayoutFinished(info, true);
        }

        @Override
        public void onWrite(PageRange[] paginas, ParcelFileDescriptor destino, CancellationSignal cancelar, WriteResultCallback resultado) {
            try (InputStream entrada = new FileInputStream(archivo);
                 OutputStream salida = new FileOutputStream(destino.getFileDescriptor())) {
                byte[] bufer = new byte[16384];
                int leidos;
                while ((leidos = entrada.read(bufer)) > 0) {
                    if (cancelar.isCanceled()) {
                        resultado.onWriteCancelled();
                        return;
                    }
                    salida.write(bufer, 0, leidos);
                }
                resultado.onWriteFinished(new PageRange[] { PageRange.ALL_PAGES });
            } catch (Exception e) {
                resultado.onWriteFailed(e.getMessage());
            }
        }
    }
}

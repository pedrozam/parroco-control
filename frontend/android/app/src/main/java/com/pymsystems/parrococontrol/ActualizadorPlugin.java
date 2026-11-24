package com.pymsystems.parrococontrol;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Actualización de la app fuera de la tienda: descarga el APK nuevo publicado en el servidor, comprueba que sea
 * Párroco Control, más nuevo que el instalado y con la huella SHA-256 publicada, y abre el instalador de Android (que
 * siempre pide confirmar a la persona). Android además exige que esté firmado con la misma llave que la instalada.
 */
@CapacitorPlugin(name = "Actualizador")
public class ActualizadorPlugin extends Plugin {

    private static final String CARPETA = "actualizacion";

    private File carpeta() {
        File d = new File(getContext().getCacheDir(), CARPETA);
        if (!d.exists()) d.mkdirs();
        return d;
    }

    private long codigoInstalado() throws PackageManager.NameNotFoundException {
        PackageInfo p = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? p.getLongVersionCode() : p.versionCode;
    }

    @Override
    public void load() {
        // Lo descargado ya instalado (o más viejo) no hace falta: se borra al arrancar.
        try {
            long actual = codigoInstalado();
            File[] archivos = carpeta().listFiles();
            if (archivos == null) return;
            for (File f : archivos) {
                PackageInfo p = getContext().getPackageManager().getPackageArchiveInfo(f.getAbsolutePath(), 0);
                long codigo = p == null ? 0 : (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? p.getLongVersionCode() : p.versionCode);
                if (codigo <= actual) f.delete();
            }
        } catch (Exception ignorado) {
            // Limpiar es opcional.
        }
    }

    @PluginMethod
    public void version(PluginCall call) {
        try {
            PackageInfo p = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject r = new JSObject();
            r.put("version", p.versionName);
            r.put("codigo", codigoInstalado());
            call.resolve(r);
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void puedeInstalar(PluginCall call) {
        JSObject r = new JSObject();
        r.put("permitido", Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls());
        call.resolve(r);
    }

    /** Abre el ajuste "Instalar apps desconocidas" de Párroco Control (sólo hace falta la primera vez). */
    @PluginMethod
    public void abrirPermiso(PluginCall call) {
        try {
            Intent i = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()))
                : new Intent(Settings.ACTION_SECURITY_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    /** Descarga el APK { url, sha256, codigo } y lo valida. Avisa el avance con el evento "progreso". */
    @PluginMethod
    public void descargar(PluginCall call) {
        String url = call.getString("url");
        String sha256 = call.getString("sha256", "").toLowerCase();
        long codigo = call.getLong("codigo", 0L);
        if (url == null || !url.startsWith("https://")) {
            call.reject("La dirección de la actualización no es válida");
            return;
        }
        new Thread(() -> {
            File destino = new File(carpeta(), "parroco-control-" + codigo + ".apk");
            File parcial = new File(carpeta(), "parroco-control-" + codigo + ".parcial");
            try {
                if (!(destino.exists() && sha256.equals(huella(destino)))) {
                    descargarArchivo(url, parcial);
                    if (!sha256.isEmpty() && !sha256.equals(huella(parcial))) {
                        parcial.delete();
                        call.reject("La descarga no coincide con la versión publicada. Se intentará más tarde");
                        return;
                    }
                    if (destino.exists()) destino.delete();
                    if (!parcial.renameTo(destino)) throw new Exception("No se pudo guardar la actualización");
                }
                PackageInfo p = getContext().getPackageManager().getPackageArchiveInfo(destino.getAbsolutePath(), 0);
                long codigoApk = p == null ? 0 : (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? p.getLongVersionCode() : p.versionCode);
                if (p == null || !getContext().getPackageName().equals(p.packageName) || codigoApk <= codigoInstalado()) {
                    destino.delete();
                    call.reject("El archivo descargado no es una versión más nueva de Párroco Control");
                    return;
                }
                JSObject r = new JSObject();
                r.put("ruta", destino.getAbsolutePath());
                r.put("version", p.versionName);
                call.resolve(r);
            } catch (Exception e) {
                parcial.delete();
                call.reject("No se pudo descargar la actualización: " + e.getMessage());
            }
        }).start();
    }

    /** Abre el instalador de Android con el APK descargado { ruta }. */
    @PluginMethod
    public void instalar(PluginCall call) {
        String ruta = call.getString("ruta");
        File f = ruta == null ? null : new File(ruta);
        if (f == null || !f.exists() || !f.getParentFile().equals(carpeta())) {
            call.reject("No hay una actualización descargada");
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    private void descargarArchivo(String url, File destino) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setRequestProperty("Cache-Control", "no-cache");
        try {
            if (c.getResponseCode() != 200) throw new Exception("el servidor respondió " + c.getResponseCode());
            long total = c.getContentLengthLong();
            long leidos = 0;
            int ultimo = -1;
            try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(destino)) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    leidos += n;
                    if (total > 0) {
                        int pct = (int) (leidos * 100 / total);
                        if (pct != ultimo) {
                            ultimo = pct;
                            JSObject e = new JSObject();
                            e.put("porcentaje", pct);
                            notifyListeners("progreso", e);
                        }
                    }
                }
            }
        } finally {
            c.disconnect();
        }
    }

    private static String huella(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(f)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
        }
        StringBuilder sb = new StringBuilder();
        for (byte b : md.digest()) sb.append(String.format("%02x", b));
        return sb.toString();
    }
}

package com.cao772.onebite;

import android.net.LocalServerSocket;
import android.net.LocalSocket;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

// The app has no Internet permission. Only the USB debugging daemon can receive
// a confirmed request, on a new randomly named local socket for each session.
final class UsbKitchen {
    private final Consumer<String> notify;
    private final ExecutorService writer = Executors.newSingleThreadExecutor();
    private volatile LocalSocket active;
    private volatile LocalServerSocket listener;
    private static final String OFF = "{\"online\":false}";

    UsbKitchen(Consumer<String> notify) { this.notify = notify; }
    boolean connected() { return active != null; }

    synchronized void listen(String channel) {
        disconnect();
        try {
            LocalServerSocket socket = new LocalServerSocket("onebite." + channel);
            listener = socket;
            new Thread(() -> receive(socket), "onebite-usb").start();
        } catch (IOException e) { notify.accept(OFF); }
    }

    private void receive(LocalServerSocket server) {
        try {
            while (listener == server) {
                try (LocalSocket peer = server.accept()) {
                    int uid = peer.getPeerCredentials().getUid();
                    if (uid != 2000 && uid != 0) continue;
                    BufferedReader input = new BufferedReader(new InputStreamReader(
                        peer.getInputStream(), StandardCharsets.UTF_8));
                    peer.setSoTimeout(5000);
                    if (!"ONEBITE/1".equals(input.readLine())) continue;
                    peer.setSoTimeout(0);
                    synchronized (this) {
                        if (server != listener) return;
                        peer.getOutputStream().write("ONEBITE/1\n".getBytes(StandardCharsets.UTF_8));
                        active = peer;
                        notify.accept("{\"online\":true}");
                    }
                    String line;
                    while ((line = input.readLine()) != null && line.length() < 100000) {
                        if (active != peer) break;
                        notify.accept(line);
                    }
                    break;
                }
            }
        } catch (IOException ignored) {
            // USB cable removed, service stopped or activity closed.
        } finally {
            synchronized (this) { if (server == listener) disconnect(); }
        }
    }

    void send(String message) {
        LocalSocket peer = active;
        if (peer == null || message == null || message.length() > 4200000 ||
            message.indexOf('\n') >= 0 || message.indexOf('\r') >= 0) {
            notify.accept(OFF);
            return;
        }
        writer.execute(() -> {
            if (active != peer) return;
            try {
                OutputStream stream = peer.getOutputStream();
                stream.write((message + "\n").getBytes(StandardCharsets.UTF_8));
                stream.flush();
            } catch (IOException e) {
                synchronized (this) { if (peer == active) disconnect(); }
            }
        });
    }
    private void disconnect() {
        LocalServerSocket previous = listener;
        listener = null;
        LocalSocket peer = active;
        active = null;
        try { if (peer != null) peer.close(); } catch (IOException ignored) {}
        try { if (previous != null) previous.close(); } catch (IOException ignored) {}
        if (peer != null) notify.accept(OFF);
    }
    synchronized void close() { disconnect(); writer.shutdownNow(); }
}

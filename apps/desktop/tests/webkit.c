#include <webkit2/webkit2.h>

static void title_changed(WebKitWebView *view, GParamSpec *param, gpointer data) {
    if (g_strcmp0(webkit_web_view_get_title(view), "ready") == 0)
        gtk_main_quit();
}

int main(int argc, char **argv) {
    gtk_init(&argc, &argv);
    g_assert_true(g_tls_backend_supports_tls(g_tls_backend_get_default()));
    GtkWidget *window = gtk_window_new(GTK_WINDOW_TOPLEVEL);
    WebKitWebView *view = WEBKIT_WEB_VIEW(webkit_web_view_new());
    gtk_container_add(GTK_CONTAINER(window), GTK_WIDGET(view));
    gtk_widget_show_all(window);
    g_signal_connect(view, "notify::title", G_CALLBACK(title_changed), NULL);
    webkit_web_view_load_html(view, "<script>document.title = 'ready'</script>", NULL);
    gtk_main();
    return 0;
}

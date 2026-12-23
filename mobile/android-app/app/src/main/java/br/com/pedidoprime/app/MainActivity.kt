package br.com.pedidoprime.app

import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.fragment.app.FragmentActivity

class MainActivity : FragmentActivity() {
    private lateinit var site: WebView

    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado)
        site = WebView(this).apply {
            fitsSystemWindows = true
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            webViewClient = object : WebViewClient() {
                // Só o endereço do sistema abre dentro do app; o resto vai para fora.
                override fun shouldOverrideUrlLoading(view: WebView, pedido: WebResourceRequest): Boolean {
                    val url = pedido.url
                    if (url.scheme == "https" && url.host == BuildConfig.HOST) return false
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, url))
                    } catch (_: ActivityNotFoundException) { }
                    return true
                }
            }
        }
        setContentView(site)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (site.canGoBack()) site.goBack() else finish()
            }
        })
        if (estado == null || site.restoreState(estado) == null) {
            site.loadUrl("https://${BuildConfig.HOST}/login")
            testarDigital()
        }
    }

    override fun onSaveInstanceState(estado: Bundle) {
        super.onSaveInstanceState(estado)
        site.saveState(estado)
    }

    private fun testarDigital() {
        ProvaBiometria.executar(this) { ok, detalhe ->
            AlertDialog.Builder(this)
                .setTitle(if (ok) "Teste aprovado" else "Teste não passou")
                .setMessage("$detalhe\n\n${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE}")
                .setPositiveButton("Abrir o sistema", null)
                .setNeutralButton("Testar de novo") { _, _ -> testarDigital() }
                .show()
        }
    }
}

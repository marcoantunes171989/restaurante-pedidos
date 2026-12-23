package br.com.pedidoprime.app

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator

/**
 * Fase 0: prova que a digital nativa abre uma chave do Android Keystore neste
 * aparelho. É o mesmo mecanismo que vai proteger a senha na fase 1.
 * Nenhum usuário ou senha é lido ou guardado aqui.
 */
object ProvaBiometria {
    private const val CHAVE = "pp_prova_biometria"

    fun executar(tela: FragmentActivity, aoTerminar: (ok: Boolean, detalhe: String) -> Unit) {
        val situacao = BiometricManager.from(tela).canAuthenticate(BIOMETRIC_STRONG)
        if (situacao != BiometricManager.BIOMETRIC_SUCCESS) {
            aoTerminar(false, "O aparelho não oferece biometria forte (código $situacao).")
            return
        }
        val cifra = try {
            cifraProtegida()
        } catch (e: Exception) {
            aoTerminar(false, "Não foi possível criar a chave (${e.javaClass.simpleName}).")
            return
        }
        val prompt = BiometricPrompt(tela, ContextCompat.getMainExecutor(tela),
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(resultado: BiometricPrompt.AuthenticationResult) {
                    try {
                        resultado.cryptoObject!!.cipher!!.doFinal("ok".toByteArray())
                        aoTerminar(true, "A digital funcionou neste celular.")
                    } catch (e: Exception) {
                        aoTerminar(false, "A chave não abriu (${e.javaClass.simpleName}).")
                    }
                }

                override fun onAuthenticationError(codigo: Int, mensagem: CharSequence) {
                    aoTerminar(false, "$mensagem (código $codigo)")
                }
            })
        val dados = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Pedido Prime")
            .setSubtitle("Confirme com a sua digital")
            .setNegativeButtonText("Cancelar")
            .setAllowedAuthenticators(BIOMETRIC_STRONG)
            .build()
        prompt.authenticate(dados, BiometricPrompt.CryptoObject(cifra))
    }

    private fun cifraProtegida(): Cipher {
        val cofre = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        cofre.deleteEntry(CHAVE)
        val gerador = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gerador.init(
            KeyGenParameterSpec.Builder(CHAVE, KeyProperties.PURPOSE_ENCRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setUserAuthenticationRequired(true)
                .setInvalidatedByBiometricEnrollment(true)
                .build()
        )
        return Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, gerador.generateKey()) }
    }
}

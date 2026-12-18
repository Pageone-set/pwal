package expo.modules.pwalcrypto

import android.util.Base64
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/**
 * PBKDF2-HMAC-SHA256 via the platform provider (API 26+). Runs on the module's background
 * queue (AsyncFunction), so the UI stays responsive during 310k iterations.
 * Inputs/outputs are base64 so no passphrase string crosses as a Java char[] longer than needed.
 */
class PwalCryptoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PwalCrypto")

    AsyncFunction("pbkdf2Sha256") { passwordB64: String, saltB64: String, iterations: Int, keyLength: Int ->
      if (iterations < 1 || keyLength < 1 || keyLength > 64) {
        throw CodedException("ERR_PBKDF2_PARAMS", "Invalid PBKDF2 parameters", null)
      }
      val pwBytes = Base64.decode(passwordB64, Base64.NO_WRAP)
      // PBEKeySpec takes chars; the JS side sends UTF-8 bytes, decode them back to UTF-16.
      val chars = String(pwBytes, Charsets.UTF_8).toCharArray()
      val spec = PBEKeySpec(chars, Base64.decode(saltB64, Base64.NO_WRAP), iterations, keyLength * 8)
      try {
        val key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
        Base64.encodeToString(key, Base64.NO_WRAP)
      } finally {
        spec.clearPassword()
        chars.fill('\u0000')
        pwBytes.fill(0)
      }
    }
  }
}

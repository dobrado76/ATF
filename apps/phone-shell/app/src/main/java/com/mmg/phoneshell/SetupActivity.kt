package com.mmg.phoneshell

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import com.mmg.phoneshell.databinding.ActivitySetupBinding

class SetupActivity : AppCompatActivity() {
  private lateinit var binding: ActivitySetupBinding

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    binding = ActivitySetupBinding.inflate(layoutInflater)
    setContentView(binding.root)

    binding.homeUrl.setText(Prefs.homeBaseUrl(this))
    binding.connect.setOnClickListener {
      val raw = binding.homeUrl.text?.toString().orEmpty()
      if (!Prefs.isValidHttpUrl(raw)) {
        Toast.makeText(this, R.string.invalid_url, Toast.LENGTH_SHORT).show()
        return@setOnClickListener
      }
      Prefs.setHomeBaseUrl(this, raw)
      startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP))
      finish()
    }
  }
}

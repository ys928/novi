package com.novi

import android.app.Activity
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.util.Locale
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

@InvokeArg
internal class SpeakArgs {
    lateinit var id: String
    lateinit var text: String
    var voice: String? = null
    var rate: Float = 1.0f
}

@TauriPlugin
class TtsPlugin(private val activity: Activity) : Plugin(activity) {
    private var tts: TextToSpeech? = null
    @Volatile
    private var ready = false
    private val initLatch = CountDownLatch(1)

    private fun withEngine(block: (TextToSpeech) -> Unit): TextToSpeech? {
        ensureEngine()
        val engine = tts
        if (engine != null && ready) {
            block(engine)
        }
        return engine
    }

    private fun ensureEngine() {
        if (tts != null) return
        synchronized(this) {
            if (tts != null) return
            activity.runOnUiThread {
                tts = TextToSpeech(activity) { status ->
                    ready = status == TextToSpeech.SUCCESS
                    initLatch.countDown()
                }
            }
            initLatch.await(15, TimeUnit.SECONDS)
        }
    }

    @Command
    fun list_voices(invoke: Invoke) {
        val engine = withEngine { } ?: return invoke.reject("TTS 未就绪")
        val voices = JSArray()
        for (v in engine.voices.orEmpty()) {
            if (v.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) == true) continue
            val row = JSObject()
            row.put("id", v.name)
            row.put("name", v.name)
            row.put("language", v.locale.toLanguageTag())
            voices.put(row)
        }
        val ret = JSObject()
        ret.put("voices", voices)
        invoke.resolve(ret)
    }

    @Command
    fun speak(invoke: Invoke) {
        val engine = withEngine { } ?: return invoke.reject("TTS 未就绪")
        val args = invoke.parseArgs(SpeakArgs::class.java)
        if (args.text.isBlank()) {
            invoke.resolve()
            return
        }
        args.voice?.let { voiceName ->
            val match = engine.voices?.firstOrNull { it.name == voiceName }
            if (match != null) {
                engine.voice = match
            }
        }
        engine.setSpeechRate(args.rate.coerceIn(0.25f, 3.0f))
        val utteranceId = args.id.ifBlank { UUID.randomUUID().toString() }
        val err = AtomicReference<String?>(null)
        val done = CountDownLatch(1)
        engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) {}
            override fun onDone(id: String?) {
                done.countDown()
            }
            @Deprecated("Deprecated in Java")
            override fun onError(id: String?) {
                err.set("朗读失败")
                done.countDown()
            }
            override fun onStop(id: String?, interrupted: Boolean) {
                done.countDown()
            }
        })
        val params = Bundle()
        params.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId)
        val result = engine.speak(args.text, TextToSpeech.QUEUE_FLUSH, params, utteranceId)
        if (result == TextToSpeech.ERROR) {
            return invoke.reject("无法排队朗读")
        }
        activity.runOnUiThread {
            Thread {
                done.await(30, TimeUnit.MINUTES)
                val e = err.get()
                if (e != null) invoke.reject(e)
                else invoke.resolve()
            }.start()
        }
    }

    @Command
    fun stop(invoke: Invoke) {
        tts?.stop()
        invoke.resolve()
    }
}
"""Train the normal / abnormal beat classifier on MIT-BIH and export it for the ESP32.

Run from the project root:  ai/.venv/Scripts/python -P ai/train.py
"""
import json
import os
import tempfile
from pathlib import Path

os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"

import numpy as np
import tensorflow as tf
import wfdb
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "mitdb"
OUT = ROOT / "ai" / "model"

FS = 360                      # sampling rate of the database and of the firmware
BEFORE, AFTER = 60, 100       # window around the R peak, after keeping 1 sample in 2 (180 Hz)
WINDOW = BEFORE + AFTER
NORMAL = set("NLRej")         # AAMI "N" class
ABNORMAL = set("AaJSVEF")     # supraventricular, ventricular and fusion beats

# Standard patient split (de Chazal et al.), paced records left out.
DS1 = [101, 106, 108, 109, 112, 114, 115, 116, 118, 119, 122, 124,
       201, 203, 205, 207, 208, 209, 215, 220, 223, 230]
DS2 = [100, 103, 105, 111, 113, 117, 121, 123, 200, 202, 210, 212,
       213, 214, 219, 221, 222, 228, 231, 232, 233, 234]
VAL = [109, 119, 201, 223]    # taken out of DS1 to choose the alert threshold

# Causal filter, so the firmware can apply exactly the same one sample by sample.
SOS = butter(2, [0.5, 40], btype="bandpass", fs=FS, output="sos")


def load(records, n_features=4):
    x, y = [], []
    for rec in records:
        record = wfdb.rdrecord(str(DATA / str(rec)))
        signal = record.p_signal[:, record.sig_name.index("MLII")]
        signal = sosfilt(SOS, signal - signal[0])
        ann = wfdb.rdann(str(DATA / str(rec)), "atr")
        beats = [(s, c) for s, c in zip(ann.sample, ann.symbol) if c in NORMAL | ABNORMAL | set("/fQ")]
        # Align on the peak of the filtered signal, as the firmware will.
        peaks = []
        for s, _ in beats:
            lo, hi = max(s - 5, 0), min(s + 20, len(signal))
            peaks.append(lo + int(np.argmax(np.abs(signal[lo:hi]))))
        rr = np.diff(peaks)
        for i in range(1, len(peaks) - 1):
            symbol = beats[i][1]
            start, stop = peaks[i] - 2 * BEFORE, peaks[i] + 2 * AFTER
            if symbol not in NORMAL | ABNORMAL or start < 0 or stop > len(signal):
                continue
            window = signal[start:stop:2].copy()
            window -= window.mean()
            window /= np.abs(window).max() + 1e-6
            # Rhythm features: interval before and after the beat, relative to the recent average.
            average = rr[max(i - 8, 0):i].mean()
            long_average = rr[max(i - 100, 0):i].mean()
            ratios = [rr[i - 1] / average, rr[i] / average,
                      rr[i - 1] / long_average, rr[i - 1] / rr[i]]
            x.append(np.concatenate([window, np.clip(ratios[:n_features], 0, 2) - 1]))
            y.append(symbol in ABNORMAL)
    return np.array(x, np.float32)[..., None], np.array(y, np.float32)


def build(n_inputs):
    L = tf.keras.layers
    inp = tf.keras.Input((n_inputs, 1))
    w = L.Cropping1D((0, n_inputs - WINDOW))(inp)
    rr = L.Flatten()(L.Cropping1D((WINDOW, 0))(inp))
    for filters, size in ((8, 7), (16, 5), (16, 3)):
        w = L.Conv1D(filters, size, padding="same", activation="relu")(w)
        w = L.MaxPooling1D(4 if filters == 8 else 2)(w)
    h = L.Concatenate()([L.Flatten()(w), rr])
    h = L.Dense(16, activation="relu")(h)
    h = L.Dropout(0.3)(h)
    return tf.keras.Model(inp, L.Dense(1, activation="sigmoid")(h))


def fit(x, y, x_val, y_val, noise=0.0, verbose=2):
    if noise:
        x = x.copy()
        x[:, :WINDOW] += np.random.normal(0, noise, x[:, :WINDOW].shape).astype(np.float32)
    model = build(x.shape[1])
    model.compile(tf.keras.optimizers.Adam(2e-3), "binary_crossentropy",
                  metrics=[tf.keras.metrics.AUC(curve="PR", name="pr")])
    weight = float((y == 0).sum() / y.sum()) ** 0.5
    model.fit(x, y, validation_data=(x_val, y_val), epochs=15, batch_size=256,
              class_weight={0: 1.0, 1: weight}, verbose=verbose,
              callbacks=[tf.keras.callbacks.EarlyStopping("val_pr", mode="max", patience=5,
                                                          restore_best_weights=True)])
    return model


def scores(y, p, threshold):
    pred = p >= threshold
    tp, fn = int((pred & (y == 1)).sum()), int((~pred & (y == 1)).sum())
    fp, tn = int((pred & (y == 0)).sum()), int((~pred & (y == 0)).sum())
    return {"accuracy": (tp + tn) / len(y), "sensitivity": tp / max(tp + fn, 1),
            "specificity": tn / max(tn + fp, 1), "precision": tp / max(tp + fp, 1),
            "tp": tp, "fn": fn, "fp": fp, "tn": tn}


def run_tflite(blob, x):
    it = tf.lite.Interpreter(model_content=blob)
    inp, out = it.get_input_details()[0], it.get_output_details()[0]
    it.resize_tensor_input(inp["index"], [len(x), *x.shape[1:]])
    it.allocate_tensors()
    scale, zero = inp["quantization"]
    it.set_tensor(inp["index"], np.clip(np.round(x / scale + zero), -128, 127).astype(np.int8))
    it.invoke()
    scale, zero = out["quantization"]
    return (it.get_tensor(out["index"]).astype(np.float32)[:, 0] - zero) * scale


def main():
    tf.keras.utils.set_random_seed(1)
    x_train, y_train = load([r for r in DS1 if r not in VAL])
    x_val, y_val = load(VAL)
    x_test, y_test = load(DS2)
    print(f"beats: train {len(y_train)} ({int(y_train.sum())} abnormal), "
          f"val {len(y_val)}, test {len(y_test)} ({int(y_test.sum())} abnormal)", flush=True)

    model = fit(x_train, y_train, x_val, y_val)

    OUT.mkdir(exist_ok=True)
    model.save(OUT / "beats.keras")
    with tempfile.TemporaryDirectory() as tmp:
        model.export(tmp, verbose=False)
        conv = tf.lite.TFLiteConverter.from_saved_model(tmp)
        conv.optimizations = [tf.lite.Optimize.DEFAULT]
        conv.representative_dataset = lambda: ([s[None]] for s in x_train[::150])
        conv.target_spec.supported_ops = [tf.lite.OpsSet.TFLITE_BUILTINS_INT8]
        conv.inference_input_type = conv.inference_output_type = tf.int8
        blob = conv.convert()
    (OUT / "beats_int8.tflite").write_bytes(blob)

    # Threshold chosen on validation patients only, never on the test set.
    p_val = run_tflite(blob, x_val)
    def f1(t):
        s = scores(y_val, p_val, t)
        return 2 * s["tp"] / max(2 * s["tp"] + s["fp"] + s["fn"], 1)
    threshold = float(max(np.arange(0.1, 0.91, 0.05), key=f1))

    result = scores(y_test, run_tflite(blob, x_test), threshold)
    params = {"fs": FS, "decimate": 2, "before": BEFORE, "after": AFTER, "threshold": round(threshold, 2),
              "sos": SOS.tolist(), "model_bytes": len(blob), "parameters": model.count_params(),
              "test_int8": result}
    (OUT / "params.json").write_text(json.dumps(params, indent=2))
    print(json.dumps({k: params[k] for k in ("threshold", "model_bytes", "parameters", "test_int8")}, indent=2))


if __name__ == "__main__":
    main()

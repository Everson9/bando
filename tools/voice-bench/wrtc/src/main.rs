// Offline WebRTC audio processing (sonora = pure-Rust port of libwebrtc's APM, the
// same NS/HPF/AGC2 blocks Chromium runs on getUserMedia audio).
//
// usage: wrtcns <out_dir> <opts> <in1.wav> [in2.wav ...]
//   opts: comma list of  hpf | agc | ns=low|moderate|high|veryhigh   (or "none")
// Writes <out_dir>/<stem>.f32 (raw float32 mono 48 kHz) and prints one JSON line with
// timing per 10 ms frame (the APM always works in 10 ms frames).
use sonora::config::{AdaptiveDigital, GainController2, HighPassFilter, NoiseSuppression, NoiseSuppressionLevel};
use sonora::{AudioProcessing, Config, StreamConfig};
use std::io::Write;
use std::time::Instant;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let out_dir = std::path::PathBuf::from(&a[1]);
    std::fs::create_dir_all(&out_dir).unwrap();
    let opts: Vec<&str> = a[2].split(',').collect();
    let mut times: Vec<f64> = Vec::new();
    for path in &a[3..] {
        let mut r = hound::WavReader::open(path).unwrap();
        let spec = r.spec();
        assert_eq!(spec.sample_rate, 48000, "expected 48 kHz input");
        assert_eq!(spec.channels, 1, "expected mono input");
        let x: Vec<f32> = match spec.sample_format {
            hound::SampleFormat::Float => r.samples::<f32>().map(|s| s.unwrap()).collect(),
            hound::SampleFormat::Int => r.samples::<i32>().map(|s| s.unwrap() as f32 / 32768.0).collect(),
        };
        let mut cfg = Config::default();
        let mut lvl = None;
        for o in &opts {
            match *o {
                "hpf" => cfg.high_pass_filter = Some(HighPassFilter::default()),
                "agc" => {
                    cfg.gain_controller2 = Some(GainController2 { adaptive_digital: Some(AdaptiveDigital::default()), ..Default::default() })
                }
                "ns=low" => lvl = Some(NoiseSuppressionLevel::Low),
                "ns=moderate" => lvl = Some(NoiseSuppressionLevel::Moderate),
                "ns=high" => lvl = Some(NoiseSuppressionLevel::High),
                "ns=veryhigh" => lvl = Some(NoiseSuppressionLevel::VeryHigh),
                "none" | "" => {}
                other => panic!("unknown opt {other}"),
            }
        }
        if let Some(level) = lvl {
            cfg.noise_suppression = Some(NoiseSuppression { level, ..Default::default() });
        }
        let mut apm = AudioProcessing::builder()
            .config(cfg)
            .capture_config(StreamConfig::new(48000, 1))
            .render_config(StreamConfig::new(48000, 1))
            .build();
        let n = x.len() / 480;
        let mut out = vec![0f32; n * 480];
        let mut d = vec![0f32; 480];
        for i in 0..n {
            let s = &x[i * 480..(i + 1) * 480];
            let t = Instant::now();
            apm.process_capture_f32(&[s], &mut [&mut d[..]]).unwrap();
            times.push(t.elapsed().as_secs_f64() * 1000.0);
            out[i * 480..(i + 1) * 480].copy_from_slice(&d);
        }
        let stem = std::path::Path::new(path).file_stem().unwrap().to_string_lossy().to_string();
        let mut f = std::fs::File::create(out_dir.join(format!("{stem}.f32"))).unwrap();
        let bytes: Vec<u8> = out.iter().flat_map(|v| v.to_le_bytes()).collect();
        f.write_all(&bytes).unwrap();
    }
    let mut t = times.clone();
    t.sort_by(|p, q| p.partial_cmp(q).unwrap());
    let mean = t.iter().sum::<f64>() / t.len() as f64;
    let p99 = t[(t.len() as f64 * 0.99) as usize];
    let worst = t[t.len() - 1];
    println!("{{\"stage\":\"webrtc_apm[{}]\",\"ms_per_10ms\":{:.4},\"p99_ms_per_10ms\":{:.4},\"worst_ms_per_10ms\":{:.4}}}", a[2], mean, p99, worst);
}

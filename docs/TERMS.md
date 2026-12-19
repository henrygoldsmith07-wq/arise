# Terms of Use

These terms govern use of Arise when you use a publicly hosted copy. If you run
Arise from your own checkout, the MIT license in `LICENSE` governs the code;
these terms do not bind you except where you redistribute a hosted copy.

**The short version:** Arise is a local-first training tool provided as-is. Your
training data lives in your browser profile. Arise does not diagnose, treat, or
predict anything about your health, and you train at your own risk.

## 1. The service

Arise is a browser application for logging resistance training and viewing
statistics derived from what you log. It runs client-side. There is no Arise
account or Arise-hosted training-data database. A hosted copy serves application
files and may have ordinary hosting-provider access logs.

The default build computes its on-device deterministic coach locally. Its
optional remote-coach request function is disabled for every endpoint. Public
exercise illustration frames may be requested from `bryllim.github.io`; those
static requests do not contain training fields.

## 2. No warranty

Arise is provided **"as is", without warranty of any kind, express or implied**,
including merchantability, fitness for a particular purpose, and
non-infringement, to the maximum extent permitted by law. The maintainers do not
warrant that the app is uninterrupted, error-free, or that recommendations
derived from your logs are correct or optimal for you.

## 3. Assumption of risk; not medical advice

- Arise is **not a medical device and does not provide medical advice**. Nothing
  in the app, including progression suggestions, readiness scores, or generated
  insight text, is a diagnosis or treatment.
- Consult a qualified health professional before starting or changing an
  exercise program, especially if you are pregnant, have an injury or a medical
  condition, or return from a long break.
- You are responsible for how you train. Stop if you feel sharp pain, dizziness,
  or shortness of breath, and seek medical care as needed.
- Load and progression suggestions are arithmetic over your own logs. They can
  be wrong. You decide what goes on the bar.

## 4. Acceptable use

When using a hosted copy you agree not to:

- attempt to break, overload, or gain unauthorized access to the hosting
  infrastructure;
- redistribute the hosted copy as if it were your own product in a way that
  suggests endorsement. Self-hosting under the MIT license is fine;
- strip required attribution or license notices from the exercise illustrations,
  which are licensed CC BY-SA 4.0 separately from the code.

## 5. Your data

Training data is stored in IndexedDB in your browser profile. The default build
does not send it to a remote coach. It can leave the browser when you export or
share a file, configure sync, or explicitly use an available integration.
Custom WebDAV and remote-coach hosts are currently blocked by the shipped CSP.

An integrations-enabled build can send the minimized aggregate documented in
`docs/PRIVACY.md` to a configured coach endpoint after your explicit request.
classifier.dev and Pulse require their own separate controls. Public
illustration requests can expose ordinary network metadata but include no
training fields. See `docs/PRIVACY_POLICY.md` and `docs/PRIVACY.md` for details.

## 6. Age

Arise is a general-audience fitness tool and is not directed at children. It is
not intended for users under 13. If you are between 13 and 17, use Arise only
with a parent's or guardian's knowledge and, ideally, qualified coaching
supervision.

## 7. Changes and availability

The maintainers may update the app, these terms, or discontinue a hosted copy.
Because Arise is local-first, discontinuation of a hosted copy does not itself
delete data already stored on your device. Export a backup from More → Data to
keep it movable; browser clearing or eviction can still erase local data.

## 8. Liability

To the maximum extent permitted by law, the maintainers are not liable for
indirect, incidental, special, consequential, or punitive damages, or for loss
of data, profits, or training progress arising from use of or inability to use
Arise.

## 9. License and third-party assets

Application code is MIT-licensed (`LICENSE`). Exercise illustration frames are
by Bryl Lim, derived from Everkinetic, and licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The upstream
notice is in the
[workout-guide attribution](https://github.com/bryllim/workout-guide/blob/main/packages/workout-guide/ATTRIBUTION.md).
Arise adaptations include frame selection and timing, a reduced-motion frame-1
hold, and a light-theme filter. Third-party libraries remain under their own
licenses. No endorsement by the illustration creators is implied.

## 10. Contact

For questions about these terms, open an issue on the project repository. Do not
attach training history, health data, credentials, or backup files.

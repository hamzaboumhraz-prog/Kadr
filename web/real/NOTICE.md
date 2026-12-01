# الجسم الواقعي

`mh.bin` و`mh.json` مبنيان بالسكربت `tools/mk_real_body.py` من مستودع MakeHuman
(github.com/makehumancommunity/makehuman): الشبكة الأساسية، أهداف الأشكال (macrodetails، measure، stomach، head)، وأوزان الهيكل العظمي.
كل هذه الأصول منشورة برخصة CC0 (ملكية عامة): يجوز استعمالها وتعديلها وبيعها دون شروط.

# الرأس من صورة

`gnm.bin` و`gnm.json` مبنيان بالسكربت `tools/mk_gnm.py` من نموذج الرأس GNM Head 3.0 من Google
(حاوية الويب في github.com/xrblocks/assets-gnm، ومن عيّنة avatar_lab في github.com/google/xrblocks)،
ومعهما أدوات المطابقة `forge/vendor/gnm/FaceFit.js` و`FaceCorrespondence.js`.
كل ذلك منشور برخصة Apache 2.0 (انظر `forge/vendor/gnm/LICENSE-*`): يجوز الاستعمال والتعديل والتوزيع والبيع مع ذكر المصدر والرخصة.
مطابقة الوجه والجسم بـ MediaPipe Tasks Vision من Google (Apache 2.0)، في `forge/vendor/mediapipe/`.

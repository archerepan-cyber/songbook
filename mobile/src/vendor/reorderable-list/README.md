Копия react-native-reorderable-list 0.18.3 (MIT, см. LICENSE) — https://github.com/omahili/react-native-reorderable-list

Правки для «Моего репертуара» (components/ReorderableListCore.tsx):
- автопрокрутка у края — плавная, каждый кадр (useFrameCallback), скорость зависит от близости пальца к краю;
  в оригинале — шаги по 100 px с паузами (медленно и рывками);
- жест списка без Gesture.Native() — обёртка перехватывала свайп ленты вкладок на iPhone.

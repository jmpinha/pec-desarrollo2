/**
 * config.js
 * Definición rigurosa del protocolo experimental de la Tarea de Selección de Wason
 * (UNED — Práctica 2 de Psicología del Desarrollo II), estímulos y reglas de clasificación.
 */
(function (global) {
  "use strict";

  const WasonApp = (global.WasonApp = global.WasonApp || {});

  /**
   * Definición de las dos condiciones experimentales: Abstracta y Facilitadora.
   */
  WasonApp.CONDITIONS = {
    abstract: {
      id: "abstract",
      name: "Condición Abstracta",
      shortName: "Abstracta",
      rule: "Si en una tarjeta hay una E por una cara, entonces hay un 4 por la otra.",
      example: {
        instruction:
          "Todas las tarjetas de este bloque tienen una letra por una cara y un número por la otra. Haz clic en la tarjeta de ejemplo para comprobarlo.",
        front: { label: "A", type: "abstract", faceTag: "Anverso" },
        back: { label: "2", type: "abstract", faceTag: "Reverso" }
      },
      simpleSummary:
        "Para comprobar la regla solo tienes que buscar los casos que podrían pillarla mintiendo: si hay una «E» (por si detrás NO hay un 4) y si hay un número distinto de 4 como el «7» (por si detrás SÍ hay una «E»).",
      patternFeedback: {
        logical_correct:
          "¡Exacto! Levantaste justo la «E» y el «7». Son las únicas dos tarjetas que podían demostrar si la regla era mentira.",
        matching_bias:
          "Elegiste la «E» y el «4», que es el fallo más habitual del cerebro humano: tendemos a buscar lo que coincide con la frase («E» y «4») en vez de buscar lo que puede romper la regla («7»).",
        only_p:
          "Acertaste levantando la «E», pero te faltó levantar el «7». Si detrás del «7» hay una «E» (como pasa aquí), la regla queda rota y no lo habrías visto.",
        all_cards:
          "Levantaste las cuatro por si acaso, pero la «D» y el «4» no hacen falta: ningún número detrás de la «D» ni ninguna letra detrás del «4» puede contradecir la regla.",
        other:
          "Recuerda el truco: solo hay que levantar las tarjetas que podrían demostrar que la regla es mentira («E» y «7»). Las otras dos nunca pueden romperla."
      },
      cards: [
        {
          role: "p",
          roleLabel: "p (antecedente verdadero)",
          front: { label: "E", type: "abstract" },
          back: { label: "4", type: "abstract" },
          shouldSelect: true,
          isFalsifier: false,
          verdictText: "Había que levantarla (cumple la regla)",
          explanation:
            "Había que levantarla: la regla dice que si hay una «E», detrás tiene que haber un 4. Si hubiera salido otro número, la regla sería falsa. Como salió un 4, esta tarjeta sí cumple."
        },
        {
          role: "no-p",
          roleLabel: "no-p (antecedente falso)",
          front: { label: "D", type: "abstract" },
          back: { label: "7", type: "abstract" },
          shouldSelect: false,
          isFalsifier: false,
          verdictText: "No hacía falta levantarla",
          explanation:
            "No hacía falta levantarla: la regla solo habla de las tarjetas con una «E». No importa qué número haya detrás de una «D», nunca puede romper la regla."
        },
        {
          role: "q",
          roleLabel: "q (consecuente verdadero)",
          front: { label: "4", type: "abstract" },
          back: { label: "E", type: "abstract" },
          shouldSelect: false,
          isFalsifier: false,
          verdictText: "No hacía falta levantarla",
          explanation:
            "No hacía falta levantarla (esta es la trampa): la regla dice «si hay E, hay 4», pero NO al revés. Detrás de un 4 puede haber cualquier otra letra (como una M o una B) y la regla seguiría siendo verdad."
        },
        {
          role: "no-q",
          roleLabel: "no-q (consecuente falso)",
          front: { label: "7", type: "abstract" },
          back: { label: "E", type: "abstract" },
          shouldSelect: true,
          isFalsifier: true,
          verdictText: "Había que levantarla (¡rompe la regla!)",
          explanation:
            "Había que levantarla: como el 7 NO es un 4, detrás no puede haber una «E». Al darle la vuelta aparece precisamente una «E», así que esta tarjeta demuestra que la regla era falsa."
        }
      ]
    },

    facilitative: {
      id: "facilitative",
      name: "Condición Facilitadora",
      shortName: "Facilitadora",
      rule: "Si una persona conduce un automóvil, entonces debe tener más de 18 años.",
      example: {
        instruction:
          "Todas las tarjetas de este bloque tienen un medio de transporte por una cara y la edad del conductor por la otra. Haz clic en la tarjeta de ejemplo para comprobarlo.",
        front: { label: "Camión", icon: "truck", type: "facilitative", faceTag: "Transporte" },
        back: { label: "50 años", icon: "age", type: "facilitative", faceTag: "Edad" }
      },
      simpleSummary:
        "Piénsalo como un control de tráfico: solo tienes que vigilar a quien conduce un «Automóvil» (para ver si es mayor de 18) y a quien tiene «16 años» (para pillarlo si conduce un coche).",
      patternFeedback: {
        logical_correct:
          "¡Exacto! Revisaste justo al conductor de «Automóvil» y al menor de «16 años». Son los dos únicos casos donde alguien puede saltarse la norma.",
        matching_bias:
          "Elegiste «Automóvil» y «41 años»: la persona de 41 años ya es mayor de edad, así que da igual si va en coche o en bici. En cambio, hacía falta mirar al menor de «16 años» para pillar la infracción.",
        only_p:
          "Bien pensado revisando al conductor de «Automóvil», pero te faltó revisar al menor de «16 años»: ahí es justo donde se esconde la persona que conduce siendo menor.",
        all_cards:
          "Levantaste las cuatro tarjetas, pero quien va en «Bicicleta» o tiene «41 años» nunca puede incumplir esta norma de tráfico.",
        other:
          "Recuerda el truco del control de tráfico: solo hay que comprobar si quien lleva un «Automóvil» es mayor de edad y si quien tiene «16 años» conduce un coche."
      },
      cards: [
        {
          role: "p",
          roleLabel: "p (antecedente verdadero)",
          front: { label: "Automóvil", icon: "car", type: "facilitative" },
          back: { label: "32 años", icon: "age", type: "facilitative" },
          shouldSelect: true,
          isFalsifier: false,
          verdictText: "Había que levantarla (cumple la norma)",
          explanation:
            "Había que levantarla: como conduce un coche, tenemos que comprobar que tiene más de 18 años. Al darle la vuelta vemos 32 años, así que cumple la norma."
        },
        {
          role: "no-p",
          roleLabel: "no-p (antecedente falso)",
          front: { label: "Bicicleta", icon: "bicycle", type: "facilitative" },
          back: { label: "11 años", icon: "age", type: "facilitative" },
          shouldSelect: false,
          isFalsifier: false,
          verdictText: "No hacía falta levantarla",
          explanation:
            "No hacía falta levantarla: la norma solo habla de conducir coches. Un niño de 11 años puede ir en bicicleta perfectamente sin romper ninguna regla."
        },
        {
          role: "q",
          roleLabel: "q (consecuente verdadero)",
          front: { label: "41 años", icon: "age", type: "facilitative" },
          back: { label: "Bicicleta", icon: "bicycle", type: "facilitative" },
          shouldSelect: false,
          isFalsifier: false,
          verdictText: "No hacía falta levantarla",
          explanation:
            "No hacía falta levantarla (esta es la trampa): una persona de 41 años es mayor de edad, así que puede ir en coche, en bici o como quiera sin infringir nada."
        },
        {
          role: "no-q",
          roleLabel: "no-q (consecuente falso)",
          front: { label: "16 años", icon: "age", type: "facilitative" },
          back: { label: "Automóvil", icon: "car", type: "facilitative" },
          shouldSelect: true,
          isFalsifier: true,
          verdictText: "Había que levantarla (¡incumple la norma!)",
          explanation:
            "Había que levantarla: como es menor de 18 años, no puede conducir un coche. Al darle la vuelta vemos «Automóvil», así que esta tarjeta pilla al infractor y demuestra que la norma se incumple."
        }
      ]
    }
  };

  /**
   * Etiquetas legibles para los modos de diseño experimental.
   */
  WasonApp.DESIGN_LABELS = {
    auto_counterbalanced: "Automático (Contrabalanceado)",
    intra_A: "Intra-grupo (Orden A: Abstracta → Facilitadora)",
    intra_B: "Intra-grupo (Orden B: Facilitadora → Abstracta)",
    inter_abstract: "Inter-grupo (Solo Abstracta)",
    inter_facilitative: "Inter-grupo (Solo Facilitadora)"
  };

  /**
   * Clasifica automáticamente el patrón de selección de un participante en un bloque.
   * @param {string[]} selectedRoles - Lista de roles seleccionados ('p', 'no-p', 'q', 'no-q').
   * @returns {{ code: string, label: string, isLogicalCorrect: boolean, tagClass: string }}
   */
  WasonApp.classifyPattern = function (selectedRoles) {
    const set = new Set(selectedRoles || []);
    const hasP = set.has("p");
    const hasNoP = set.has("no-p");
    const hasQ = set.has("q");
    const hasNoQ = set.has("no-q");
    const size = set.size;

    if (size === 2 && hasP && hasNoQ) {
      return {
        code: "logical_correct",
        label: "Acierto lógico (p + no-q)",
        friendlyLabel: "¡Perfecto! Acertaste las dos tarjetas clave",
        isLogicalCorrect: true,
        tagClass: "logical"
      };
    }

    if (size === 2 && hasP && hasQ) {
      return {
        code: "matching_bias",
        label: "Sesgo de emparejamiento / verificación (p + q)",
        friendlyLabel: "Casi — caíste en la trampa más común",
        isLogicalCorrect: false,
        tagClass: "matching"
      };
    }

    if (size === 1 && hasP) {
      return {
        code: "only_p",
        label: "Solo p",
        friendlyLabel: "Te faltó una tarjeta clave",
        isLogicalCorrect: false,
        tagClass: "other"
      };
    }

    if (size === 4 && hasP && hasNoP && hasQ && hasNoQ) {
      return {
        code: "all_cards",
        label: "Todas las cartas",
        friendlyLabel: "Levantaste tarjetas de más",
        isLogicalCorrect: false,
        tagClass: "other"
      };
    }

    return {
      code: "other",
      label: "Otro patrón",
      friendlyLabel: "No del todo — revisa las tarjetas clave",
      isLogicalCorrect: false,
      tagClass: "other"
    };
  };

  /**
   * Baraja una copia de un array usando Fisher-Yates (sin mutar el original).
   * @template T
   * @param {T[]} list
   * @returns {T[]}
   */
  WasonApp.shuffleArray = function (list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  };
})(window);

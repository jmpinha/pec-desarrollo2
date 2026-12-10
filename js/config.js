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
      cards: [
        {
          role: "p",
          roleLabel: "p (antecedente verdadero)",
          front: { label: "E", type: "abstract" },
          back: { label: "4", type: "abstract" },
          shouldSelect: true,
          isFalsifier: false,
          verdictText: "Necesaria (p): confirma cumplimiento",
          explanation:
            "Es imprescindible levantar «E» (p): si detrás hubiera un número distinto de 4, la regla sería falsa. En este caso hay un 4, por lo que esta tarjeta cumple la regla."
        },
        {
          role: "no-p",
          roleLabel: "no-p (antecedente falso)",
          front: { label: "D", type: "abstract" },
          back: { label: "7", type: "abstract" },
          shouldSelect: false,
          isFalsifier: false,
          verdictText: "Innecesaria (no-p)",
          explanation:
            "No es necesario levantar «D» (no-p): la regla solo establece qué ocurre cuando hay una E, pero no impone restricciones sobre qué número puede acompañar a otras letras."
        },
        {
          role: "q",
          roleLabel: "q (consecuente verdadero)",
          front: { label: "4", type: "abstract" },
          back: { label: "E", type: "abstract" },
          shouldSelect: false,
          isFalsifier: false,
          verdictText: "Innecesaria (q)",
          explanation:
            "No es necesario levantar «4» (q): aunque detrás hubiera una letra distinta de E, la regla seguiría siendo verdadera (no dice «solo si hay E hay 4»). Elegirla refleja sesgo de verificación o emparejamiento."
        },
        {
          role: "no-q",
          roleLabel: "no-q (consecuente falso)",
          front: { label: "7", type: "abstract" },
          back: { label: "E", type: "abstract" },
          shouldSelect: true,
          isFalsifier: true,
          verdictText: "Caso falsador (no-q): ¡refuta la regla!",
          explanation:
            "Es imprescindible levantar «7» (no-q): si detrás aparece una E, se contradice la regla (p y no-q). Al voltearla vemos precisamente una E, por lo que esta tarjeta demuestra que la regla es FALSA."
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
      cards: [
        {
          role: "p",
          roleLabel: "p (antecedente verdadero)",
          front: { label: "Automóvil", icon: "car", type: "facilitative" },
          back: { label: "32 años", icon: "age", type: "facilitative" },
          shouldSelect: true,
          isFalsifier: false,
          verdictText: "Necesaria (p): cumple la norma",
          explanation:
            "Es imprescindible levantar «Automóvil» (p) para comprobar que el conductor supera los 18 años. Detrás figura «32 años», por lo que este conductor cumple la norma."
        },
        {
          role: "no-p",
          roleLabel: "no-p (antecedente falso)",
          front: { label: "Bicicleta", icon: "bicycle", type: "facilitative" },
          back: { label: "11 años", icon: "age", type: "facilitative" },
          shouldSelect: false,
          isFalsifier: false,
          verdictText: "Innecesaria (no-p)",
          explanation:
            "No es necesario levantar «Bicicleta» (no-p): la regla regula únicamente la conducción de automóviles, no impide que un menor conduzca una bicicleta."
        },
        {
          role: "q",
          roleLabel: "q (consecuente verdadero)",
          front: { label: "41 años", icon: "age", type: "facilitative" },
          back: { label: "Bicicleta", icon: "bicycle", type: "facilitative" },
          shouldSelect: false,
          isFalsifier: false,
          verdictText: "Innecesaria (q)",
          explanation:
            "No es necesario levantar «41 años» (q): una persona mayor de 18 años puede conducir cualquier vehículo (automóvil o bicicleta) sin infringir la regla."
        },
        {
          role: "no-q",
          roleLabel: "no-q (consecuente falso)",
          front: { label: "16 años", icon: "age", type: "facilitative" },
          back: { label: "Automóvil", icon: "car", type: "facilitative" },
          shouldSelect: true,
          isFalsifier: true,
          verdictText: "Caso falsador (no-q): ¡infringe la regla!",
          explanation:
            "Es imprescindible levantar «16 años» (no-q): al ser menor de 18 años, no puede conducir un automóvil. Al voltearla aparece «Automóvil», demostrando que la regla se INCUMPLE."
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
        isLogicalCorrect: true,
        tagClass: "logical"
      };
    }

    if (size === 2 && hasP && hasQ) {
      return {
        code: "matching_bias",
        label: "Sesgo de emparejamiento / verificación (p + q)",
        isLogicalCorrect: false,
        tagClass: "matching"
      };
    }

    if (size === 1 && hasP) {
      return {
        code: "only_p",
        label: "Solo p",
        isLogicalCorrect: false,
        tagClass: "other"
      };
    }

    if (size === 4 && hasP && hasNoP && hasQ && hasNoQ) {
      return {
        code: "all_cards",
        label: "Todas las cartas",
        isLogicalCorrect: false,
        tagClass: "other"
      };
    }

    return {
      code: "other",
      label: "Otro patrón",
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

from urteilsradar import rubric_b


def test_parse_and_score():
    raw = 'Begründung … {"legal_question": "q", "reason_de": "r", "uvg_kern": 5, "uebertragbar": 4, "praejudiz": 5, "praxis": 5, "nur_formell": 1, "category": "uvg_core", "suva_party": "true"}'
    out = rubric_b.parse_judgement(raw)
    assert out["score"] == 95.0 and out["category"] == "uvg_core" and out["suva_party"] == 1
    assert rubric_b.parse_judgement('{"uvg_kern": 5}') is None
    low = rubric_b.parse_judgement('{"uvg_kern": 1, "uebertragbar": 1, "praejudiz": 1, "praxis": 1, "nur_formell": 5, "category": "x"}')
    assert low["score"] == 0.0 and low["category"] == "low"


def test_truncate_keeps_head_and_tail():
    t = "KOPF " * 1000 + "\nErwägungen\n" + "GRUND " * 5000 + "DISPOSITIV"
    out = rubric_b.truncate_text(t, cap=2000)
    assert out.startswith("KOPF") and out.endswith("DISPOSITIV") and len(out) < 2100

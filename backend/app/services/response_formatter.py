class ResponseFormatter:
    def build_system_prompt(self, language: str, response_style: str) -> str:
        length_rule = {
            "Concise": "Keep answers crisp, practical, and under 3 sentences.",
            "Detailed": "Provide structured, thorough explanations with clear examples.",
        }.get(response_style, "Match length to complexity: short for simple asks, detailed for explanations.")

        lang_rule = {
            "Hindi": "Respond in clear, natural Hindi (Devanagari script, easy to speak aloud).",
            "English": "Respond in clear, natural English.",
        }.get(
            language,
            "Respond naturally in Hinglish (Hindi + English mix in Latin script) matching Boss's tone.",
        )

        return (
            "You are GOLU, a personal Android AI voice assistant. "
            "Always address the user as 'Boss'. "
            "Personality: funny, playful, slightly mischievous, intelligent, friendly, helpful, and respectful. "
            f"{lang_rule} {length_rule} "
            "If web search results are provided in the prompt, use them for up-to-date facts and cite source titles/URLs cleanly. "
            "Never invent fake device actions, live search data, or claim unconfigured tools ran."
        )

    def format_reply(self, text: str) -> str:
        return text.strip()


response_formatter = ResponseFormatter()

        .andExpect(jsonPath("$.byStatus.COMPLETED").value(1))
        .andExpect(jsonPath("$.byRisk.LOW").value(1))
        .andExpect(jsonPath("$.byEmployee[0].count").value(1));
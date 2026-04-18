function buildSwaggerSpec({port, publicBackendUrl}) {
  const serverUrl = publicBackendUrl || `http://localhost:${port || 3001}`;

  return {
    openapi: '3.0.3',
    info: {
      title: 'Auto Video Generator API',
      version: '1.0.0',
      description: 'Backend API for script generation, job control, voice previews, and video rendering.'
    },
    servers: [
      {
        url: serverUrl
      }
    ],
    tags: [
      {name: 'System'},
      {name: 'Voices'},
      {name: 'Jobs'},
      {name: 'Generation'}
    ],
    components: {
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            error: {type: 'string'},
            jobId: {type: 'string'}
          }
        },
        Voice: {
          type: 'object',
          properties: {
            id: {type: 'string'},
            label: {type: 'string'},
            tone: {type: 'string'},
            sample: {type: 'string'},
            language: {type: 'string'},
            previewUrl: {type: 'string'}
          }
        },
        VoiceListResponse: {
          type: 'object',
          properties: {
            voices: {
              type: 'array',
              items: {$ref: '#/components/schemas/Voice'}
            }
          }
        },
        GenerateRequest: {
          type: 'object',
          required: ['prompt'],
          properties: {
            prompt: {type: 'string'},
            mode: {
              type: 'string',
              enum: ['stock', 'motion', 'hybrid'],
              default: 'hybrid'
            },
            outputFormat: {
              type: 'string',
              enum: ['video', 'reel'],
              default: 'reel'
            },
            voiceId: {type: 'string', default: 'af_sarah'},
            narratorEnabled: {type: 'boolean', default: false},
            targetDuration: {type: 'number', minimum: 15, maximum: 180, default: 45},
            jobId: {type: 'string'}
          }
        },
        RetryRequest: {
          allOf: [
            {$ref: '#/components/schemas/GenerateRequest'},
            {
              type: 'object',
              properties: {
                stage: {
                  type: 'string',
                  enum: ['script', 'visuals', 'voice', 'narrator', 'subtitles', 'assembly'],
                  default: 'script'
                }
              }
            }
          ]
        },
        HistoryJob: {
          type: 'object',
          properties: {
            id: {type: 'string'},
            prompt: {type: 'string'},
            mode: {type: 'string'},
            outputFormat: {type: 'string'},
            voiceId: {type: 'string'},
            narratorEnabled: {type: 'boolean'},
            targetDuration: {type: 'number'},
            status: {type: 'string'},
            stage: {type: 'string'},
            error: {type: 'string'},
            createdAt: {type: 'string'},
            updatedAt: {type: 'string'}
          }
        },
        JobsResponse: {
          type: 'object',
          properties: {
            jobs: {
              type: 'array',
              items: {$ref: '#/components/schemas/HistoryJob'}
            }
          }
        },
        JobLog: {
          type: 'object',
          properties: {
            stage: {type: 'string'},
            message: {type: 'string'},
            timestamp: {type: 'string'}
          }
        },
        JobProgressEntry: {
          type: 'object',
          properties: {
            percent: {type: 'number', minimum: 0, maximum: 100},
            state: {
              type: 'string',
              enum: ['active', 'done', 'failed', 'cancelled']
            },
            phase: {type: 'string'},
            message: {type: 'string'},
            completedChunks: {type: 'number'},
            totalChunks: {type: 'number'},
            updatedAt: {type: 'string'}
          }
        },
        JobProgress: {
          type: 'object',
          additionalProperties: {$ref: '#/components/schemas/JobProgressEntry'},
          example: {
            voice: {
              percent: 67,
              state: 'active',
              phase: 'tts',
              completedChunks: 2,
              totalChunks: 3,
              message: 'Finished chunk 2 of 3',
              updatedAt: '2026-04-02T10:00:00.000Z'
            },
            narrator: {
              percent: 54,
              state: 'active',
              phase: 'render',
              message: 'Intro: Rendering frames (18%)',
              updatedAt: '2026-04-02T10:00:30.000Z'
            }
          }
        },
        Scene: {
          type: 'object',
          properties: {
            text: {type: 'string'},
            type: {type: 'string', enum: ['real', 'abstract']},
            visual: {type: 'string'},
            keywords: {
              type: 'array',
              items: {type: 'string'}
            },
            duration: {type: 'number'}
          }
        },
        GenerationResult: {
          type: 'object',
          properties: {
            jobId: {type: 'string'},
            prompt: {type: 'string'},
            mode: {type: 'string'},
            outputFormat: {type: 'string'},
            voiceId: {type: 'string'},
            narratorEnabled: {type: 'boolean'},
            selectedVoiceId: {type: 'string'},
            targetDuration: {type: 'number'},
            script: {type: 'string'},
            scenes: {
              type: 'array',
              items: {$ref: '#/components/schemas/Scene'}
            },
            approvalRequired: {type: 'boolean'},
            voiceProvider: {type: 'string'},
            narratorProvider: {type: 'string'},
            narratorVideoPath: {type: 'string'},
            finalVideoPath: {type: 'string'},
            videoUrl: {type: 'string'},
            downloadUrl: {type: 'string'},
            subtitlesUrl: {type: 'string'},
            subtitlesDownloadUrl: {type: 'string'},
            filesUrl: {type: 'string'},
            metadataPath: {type: 'string'},
            duration: {type: 'number'},
            videoFormat: {type: 'string'},
            videoSizeBytes: {type: 'number'},
            logs: {
              type: 'array',
              items: {$ref: '#/components/schemas/JobLog'}
            }
          }
        },
        JobResponse: {
          type: 'object',
          properties: {
            id: {type: 'string'},
            prompt: {type: 'string'},
            mode: {type: 'string'},
            outputFormat: {type: 'string'},
            voiceId: {type: 'string'},
            narratorEnabled: {type: 'boolean'},
            targetDuration: {type: 'number'},
            status: {type: 'string'},
            stage: {type: 'string'},
            error: {type: 'string'},
            createdAt: {type: 'string'},
            updatedAt: {type: 'string'},
            logs: {
              type: 'array',
              items: {$ref: '#/components/schemas/JobLog'}
            },
            progress: {$ref: '#/components/schemas/JobProgress'},
            project: {$ref: '#/components/schemas/GenerationResult'}
          }
        },
        ApproveAcceptedResponse: {
          type: 'object',
          properties: {
            ok: {type: 'boolean'},
            jobId: {type: 'string'},
            status: {type: 'string', example: 'processing'},
            stage: {type: 'string', example: 'visuals'}
          }
        },
        HealthResponse: {
          type: 'object',
          properties: {
            ok: {type: 'boolean'}
          }
        }
      }
    },
    paths: {
      '/health': {
        get: {
          tags: ['System'],
          summary: 'Health check',
          responses: {
            200: {
              description: 'Service is healthy',
              content: {
                'application/json': {
                  schema: {$ref: '#/components/schemas/HealthResponse'}
                }
              }
            }
          }
        }
      },
      '/voices': {
        get: {
          tags: ['Voices'],
          summary: 'List available Kokoro voices',
          responses: {
            200: {
              description: 'Voice catalog',
              content: {
                'application/json': {
                  schema: {$ref: '#/components/schemas/VoiceListResponse'}
                }
              }
            }
          }
        }
      },
      '/voices/{id}/preview': {
        get: {
          tags: ['Voices'],
          summary: 'Get cached preview audio for a voice',
          parameters: [
            {
              in: 'path',
              name: 'id',
              required: true,
              schema: {type: 'string'}
            }
          ],
          responses: {
            200: {
              description: 'Preview MP3',
              content: {
                'audio/mpeg': {
                  schema: {
                    type: 'string',
                    format: 'binary'
                  }
                }
              }
            },
            404: {
              description: 'Voice not found'
            }
          }
        }
      },
      '/jobs': {
        get: {
          tags: ['Jobs'],
          summary: 'List recent jobs',
          parameters: [
            {
              in: 'query',
              name: 'limit',
              schema: {type: 'number', default: 20}
            }
          ],
          responses: {
            200: {
              description: 'Recent jobs',
              content: {
                'application/json': {
                  schema: {$ref: '#/components/schemas/JobsResponse'}
                }
              }
            }
          }
        }
      },
      '/jobs/{id}': {
        get: {
          tags: ['Jobs'],
          summary: 'Get a single job with project payload',
          parameters: [
            {
              in: 'path',
              name: 'id',
              required: true,
              schema: {type: 'string'}
            }
          ],
          responses: {
            200: {
              description: 'Job state',
              content: {
                'application/json': {
                  schema: {$ref: '#/components/schemas/JobResponse'}
                }
              }
            },
            404: {
              description: 'Job not found',
              content: {
                'application/json': {
                  schema: {$ref: '#/components/schemas/ErrorResponse'}
                }
              }
            }
          }
        }
      },
      '/jobs/{id}/files': {
        get: {
          tags: ['Jobs'],
          summary: 'Open generated files page for a job',
          parameters: [
            {
              in: 'path',
              name: 'id',
              required: true,
              schema: {type: 'string'}
            }
          ],
          responses: {
            200: {
              description: 'HTML files page',
              content: {
                'text/html': {
                  schema: {type: 'string'}
                }
              }
            }
          }
        }
      },
      '/jobs/{id}/cancel': {
        post: {
          tags: ['Jobs'],
          summary: 'Cancel a running job',
          parameters: [
            {
              in: 'path',
              name: 'id',
              required: true,
              schema: {type: 'string'}
            }
          ],
          responses: {
            200: {
              description: 'Updated job state',
              content: {
                'application/json': {
                  schema: {$ref: '#/components/schemas/JobResponse'}
                }
              }
            },
            404: {
              description: 'Job not found'
            }
          }
        }
      },
      '/jobs/{id}/retry': {
        post: {
          tags: ['Jobs'],
          summary: 'Retry a job from a specific pipeline stage',
          parameters: [
            {
              in: 'path',
              name: 'id',
              required: true,
              schema: {type: 'string'}
            }
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {$ref: '#/components/schemas/RetryRequest'}
              }
            }
          },
          responses: {
            200: {
              description: 'Generation result',
              content: {
                'application/json': {
                  schema: {$ref: '#/components/schemas/GenerationResult'}
                }
              }
            },
            400: {
              description: 'Validation error'
            },
            409: {
              description: 'Cancelled job'
            }
          }
        }
      },
      '/jobs/{id}/approve': {
        post: {
          tags: ['Jobs'],
          summary: 'Approve a script and continue rendering asynchronously',
          parameters: [
            {
              in: 'path',
              name: 'id',
              required: true,
              schema: {type: 'string'}
            }
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {$ref: '#/components/schemas/GenerateRequest'}
              }
            }
          },
          responses: {
            202: {
              description: 'Job accepted and resumed in the background',
              content: {
                'application/json': {
                  schema: {$ref: '#/components/schemas/ApproveAcceptedResponse'}
                }
              }
            },
            404: {
              description: 'Job not found'
            }
          }
        }
      },
      '/generate-script': {
        post: {
          tags: ['Generation'],
          summary: 'Generate script and scene plan only',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {$ref: '#/components/schemas/GenerateRequest'}
              }
            }
          },
          responses: {
            200: {
              description: 'Script preview result',
              content: {
                'application/json': {
                  schema: {$ref: '#/components/schemas/GenerationResult'}
                }
              }
            }
          }
        }
      },
      '/generate-video': {
        post: {
          tags: ['Generation'],
          summary: 'Generate a full video without pausing at approval',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {$ref: '#/components/schemas/GenerateRequest'}
              }
            }
          },
          responses: {
            200: {
              description: 'Full generation result',
              content: {
                'application/json': {
                  schema: {$ref: '#/components/schemas/GenerationResult'}
                }
              }
            }
          }
        }
      }
    }
  };
}

module.exports = {
  buildSwaggerSpec
};

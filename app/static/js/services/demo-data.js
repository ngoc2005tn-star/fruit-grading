// Dữ liệu minh họa cố định cho chế độ demo (khi chưa kết nối backend).
// Vùng quả và đặc trưng màu/hình dạng được tính sẵn bằng xử lý ảnh; loại quả lấy theo nguồn ảnh;
// cấp A/B/C được gán sẵn để trình diễn giao diện - KHÔNG phải kết quả mô hình AI.
export const DEMO_SAMPLES = [
 {
  "sample_id": "apple",
  "title": "Táo (Fruits-360, CC BY-SA 4.0)",
  "image": "/static/img/apple.jpg",
  "result": {
   "id": "DEMO-APPLE",
   "created_at": null,
   "model_id": null,
   "inference_ms": null,
   "image_width": 370,
   "image_height": 340,
   "demo": true,
   "marker": {
    "detected": false,
    "size_mm": null,
    "corners": null
   },
   "objects": [
    {
     "id": "obj-1",
     "fruit_type": "apple",
     "confidence": null,
     "class_probs": null,
     "bbox": [
      0,
      0,
      369,
      339
     ],
     "segmentation_polygon": [
      [
       133,
       0
      ],
      [
       136,
       16
      ],
      [
       146,
       35
      ],
      [
       146,
       44
      ],
      [
       98,
       52
      ],
      [
       58,
       70
      ],
      [
       26,
       104
      ],
      [
       13,
       127
      ],
      [
       5,
       152
      ],
      [
       0,
       153
      ],
      [
       0,
       228
      ],
      [
       5,
       229
      ],
      [
       16,
       260
      ],
      [
       31,
       283
      ],
      [
       54,
       305
      ],
      [
       82,
       322
      ],
      [
       109,
       330
      ],
      [
       160,
       332
      ],
      [
       187,
       329
      ],
      [
       189,
       332
      ],
      [
       202,
       332
      ],
      [
       203,
       339
      ],
      [
       212,
       339
      ],
      [
       214,
       327
      ],
      [
       262,
       322
      ],
      [
       300,
       307
      ],
      [
       338,
       278
      ],
      [
       351,
       262
      ],
      [
       363,
       228
      ],
      [
       369,
       226
      ],
      [
       369,
       147
      ],
      [
       363,
       145
      ],
      [
       363,
       137
      ],
      [
       345,
       97
      ],
      [
       326,
       74
      ],
      [
       275,
       48
      ],
      [
       246,
       43
      ],
      [
       163,
       42
      ],
      [
       156,
       30
      ],
      [
       149,
       0
      ]
     ],
     "calibrated": false,
     "measurement_mm": {
      "length": null,
      "width": null,
      "diameter": null
     },
     "size_class": null,
     "appearance": {
      "color": "Cam / nâu",
      "color_hex": "#5d3c2b",
      "shape": "Hơi thuôn",
      "aspect_ratio": 1.14,
      "circularity": 0.72,
      "defect_percent": null
     },
     "quality": null,
     "grade": "A",
     "grade_reasons": [
      {
       "criterion": "Dữ liệu minh họa",
       "passed": null,
       "detail": "Cấp được gán sẵn cho ảnh mẫu để trình diễn giao diện – không phải kết quả của mô hình AI."
      },
      {
       "criterion": "Kích thước",
       "passed": null,
       "detail": "Ảnh mẫu không có vật chuẩn (thẻ ngân hàng) – chưa đo được kích thước thực tế."
      }
     ]
    }
   ],
   "warnings": [
    "Chế độ demo: kết quả minh họa cố định cho ảnh mẫu."
   ]
  }
 },
 {
  "sample_id": "tomato",
  "title": "Cà chua (Fruits-360, CC BY-SA 4.0)",
  "image": "/static/img/tomato.jpg",
  "result": {
   "id": "DEMO-TOMATO",
   "created_at": null,
   "model_id": null,
   "inference_ms": null,
   "image_width": 384,
   "image_height": 402,
   "demo": true,
   "marker": {
    "detected": false,
    "size_mm": null,
    "corners": null
   },
   "objects": [
    {
     "id": "obj-1",
     "fruit_type": "tomato",
     "confidence": null,
     "class_probs": null,
     "bbox": [
      0,
      0,
      383,
      401
     ],
     "segmentation_polygon": [
      [
       159,
       0
      ],
      [
       158,
       5
      ],
      [
       133,
       10
      ],
      [
       104,
       25
      ],
      [
       74,
       48
      ],
      [
       65,
       65
      ],
      [
       42,
       87
      ],
      [
       14,
       145
      ],
      [
       6,
       181
      ],
      [
       0,
       183
      ],
      [
       0,
       249
      ],
      [
       5,
       250
      ],
      [
       22,
       303
      ],
      [
       35,
       325
      ],
      [
       67,
       358
      ],
      [
       91,
       375
      ],
      [
       115,
       387
      ],
      [
       151,
       396
      ],
      [
       152,
       401
      ],
      [
       248,
       401
      ],
      [
       251,
       391
      ],
      [
       281,
       379
      ],
      [
       310,
       360
      ],
      [
       352,
       312
      ],
      [
       366,
       278
      ],
      [
       378,
       220
      ],
      [
       383,
       219
      ],
      [
       383,
       142
      ],
      [
       378,
       141
      ],
      [
       363,
       106
      ],
      [
       343,
       74
      ],
      [
       295,
       27
      ],
      [
       262,
       10
      ],
      [
       243,
       5
      ],
      [
       242,
       0
      ]
     ],
     "calibrated": false,
     "measurement_mm": {
      "length": null,
      "width": null,
      "diameter": null
     },
     "size_class": null,
     "appearance": {
      "color": "Cam / nâu",
      "color_hex": "#7a401d",
      "shape": "Tròn đều",
      "aspect_ratio": 1.06,
      "circularity": 0.85,
      "defect_percent": null
     },
     "quality": null,
     "grade": "B",
     "grade_reasons": [
      {
       "criterion": "Dữ liệu minh họa",
       "passed": null,
       "detail": "Cấp được gán sẵn cho ảnh mẫu để trình diễn giao diện – không phải kết quả của mô hình AI."
      },
      {
       "criterion": "Kích thước",
       "passed": null,
       "detail": "Ảnh mẫu không có vật chuẩn (thẻ ngân hàng) – chưa đo được kích thước thực tế."
      }
     ]
    }
   ],
   "warnings": [
    "Chế độ demo: kết quả minh họa cố định cho ảnh mẫu."
   ]
  }
 },
 {
  "sample_id": "mango",
  "title": "Xoài Alphonso (Mendeley Data, CC BY 4.0)",
  "image": "/static/img/mango.jpg",
  "result": {
   "id": "DEMO-MANGO",
   "created_at": null,
   "model_id": null,
   "inference_ms": null,
   "image_width": 1200,
   "image_height": 900,
   "demo": true,
   "marker": {
    "detected": false,
    "size_mm": null,
    "corners": null
   },
   "objects": [
    {
     "id": "obj-1",
     "fruit_type": "mango",
     "confidence": null,
     "class_probs": null,
     "bbox": [
      379,
      173,
      828,
      772
     ],
     "segmentation_polygon": [
      [
       599,
       172
      ],
      [
       549,
       181
      ],
      [
       496,
       202
      ],
      [
       470,
       217
      ],
      [
       419,
       271
      ],
      [
       393,
       322
      ],
      [
       380,
       367
      ],
      [
       378,
       446
      ],
      [
       391,
       526
      ],
      [
       404,
       568
      ],
      [
       453,
       663
      ],
      [
       494,
       706
      ],
      [
       545,
       744
      ],
      [
       596,
       766
      ],
      [
       643,
       770
      ],
      [
       680,
       761
      ],
      [
       723,
       731
      ],
      [
       749,
       703
      ],
      [
       778,
       654
      ],
      [
       804,
       583
      ],
      [
       819,
       519
      ],
      [
       826,
       399
      ],
      [
       819,
       348
      ],
      [
       804,
       301
      ],
      [
       768,
       243
      ],
      [
       744,
       219
      ],
      [
       693,
       185
      ],
      [
       650,
       174
      ]
     ],
     "calibrated": false,
     "measurement_mm": {
      "length": null,
      "width": null,
      "diameter": null
     },
     "size_class": null,
     "appearance": {
      "color": "Xanh lá",
      "color_hex": "#546a31",
      "shape": "Hơi thuôn",
      "aspect_ratio": 1.33,
      "circularity": 0.85,
      "defect_percent": null
     },
     "quality": null,
     "grade": "A",
     "grade_reasons": [
      {
       "criterion": "Dữ liệu minh họa",
       "passed": null,
       "detail": "Cấp được gán sẵn cho ảnh mẫu để trình diễn giao diện – không phải kết quả của mô hình AI."
      },
      {
       "criterion": "Kích thước",
       "passed": null,
       "detail": "Ảnh mẫu không có vật chuẩn (thẻ ngân hàng) – chưa đo được kích thước thực tế."
      }
     ]
    }
   ],
   "warnings": [
    "Chế độ demo: kết quả minh họa cố định cho ảnh mẫu."
   ]
  }
 },
 {
  "sample_id": "banana",
  "title": "Chuối (Banana ripening dataset, CC BY 4.0)",
  "image": "/static/img/banana.jpg",
  "result": {
   "id": "DEMO-BANANA",
   "created_at": null,
   "model_id": null,
   "inference_ms": null,
   "image_width": 224,
   "image_height": 205,
   "demo": true,
   "marker": {
    "detected": false,
    "size_mm": null,
    "corners": null
   },
   "objects": [
    {
     "id": "obj-1",
     "fruit_type": "banana",
     "confidence": null,
     "class_probs": null,
     "bbox": [
      0,
      15,
      202,
      127
     ],
     "segmentation_polygon": [
      [
       3,
       24
      ],
      [
       3,
       31
      ],
      [
       0,
       36
      ],
      [
       2,
       40
      ],
      [
       0,
       57
      ],
      [
       14,
       73
      ],
      [
       41,
       90
      ],
      [
       43,
       94
      ],
      [
       50,
       95
      ],
      [
       56,
       100
      ],
      [
       61,
       100
      ],
      [
       61,
       102
      ],
      [
       66,
       102
      ],
      [
       72,
       107
      ],
      [
       80,
       108
      ],
      [
       80,
       110
      ],
      [
       86,
       113
      ],
      [
       98,
       115
      ],
      [
       98,
       117
      ],
      [
       112,
       121
      ],
      [
       120,
       121
      ],
      [
       120,
       123
      ],
      [
       128,
       123
      ],
      [
       128,
       125
      ],
      [
       136,
       127
      ],
      [
       167,
       126
      ],
      [
       167,
       124
      ],
      [
       177,
       121
      ],
      [
       188,
       108
      ],
      [
       191,
       108
      ],
      [
       198,
       97
      ],
      [
       202,
       81
      ],
      [
       201,
       70
      ],
      [
       196,
       58
      ],
      [
       186,
       50
      ],
      [
       182,
       32
      ],
      [
       183,
       25
      ],
      [
       178,
       25
      ],
      [
       173,
       16
      ],
      [
       171,
       16
      ],
      [
       165,
       38
      ],
      [
       175,
       38
      ],
      [
       176,
       53
      ],
      [
       172,
       53
      ],
      [
       169,
       46
      ],
      [
       166,
       45
      ],
      [
       169,
       51
      ],
      [
       167,
       57
      ],
      [
       159,
       57
      ],
      [
       151,
       54
      ],
      [
       151,
       52
      ],
      [
       136,
       49
      ],
      [
       132,
       45
      ],
      [
       122,
       43
      ],
      [
       119,
       40
      ],
      [
       81,
       28
      ],
      [
       78,
       24
      ],
      [
       66,
       21
      ],
      [
       63,
       18
      ],
      [
       45,
       14
      ],
      [
       21,
       14
      ],
      [
       7,
       19
      ]
     ],
     "calibrated": false,
     "measurement_mm": {
      "length": null,
      "width": null,
      "diameter": null
     },
     "size_class": null,
     "appearance": {
      "color": "Vàng",
      "color_hex": "#7a6128",
      "shape": "Thuôn dài",
      "aspect_ratio": 1.82,
      "circularity": 0.35,
      "defect_percent": null
     },
     "quality": null,
     "grade": "C",
     "grade_reasons": [
      {
       "criterion": "Dữ liệu minh họa",
       "passed": null,
       "detail": "Cấp được gán sẵn cho ảnh mẫu để trình diễn giao diện – không phải kết quả của mô hình AI."
      },
      {
       "criterion": "Kích thước",
       "passed": null,
       "detail": "Ảnh mẫu không có vật chuẩn (thẻ ngân hàng) – chưa đo được kích thước thực tế."
      }
     ]
    }
   ],
   "warnings": [
    "Chế độ demo: kết quả minh họa cố định cho ảnh mẫu."
   ]
  }
 }
];
